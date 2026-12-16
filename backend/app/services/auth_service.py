from typing import Optional
from sqlalchemy import select, update, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User, UserRole
from app.schemas.auth import UserCreate
from app.core.security import get_password_hash, verify_password
from app.core.config import get_settings
from app.services.log_service import LogService, USER_LOGIN


class AuthService:
    """Service for authentication operations."""
    
    def __init__(self, db: AsyncSession):
        self.db = db

    @staticmethod
    def normalize_email(email: str) -> str:
        """Canonicalize user email for case-insensitive lookup and storage."""
        return email.strip().lower()
    
    async def get_user_by_email(self, email: str) -> Optional[User]:
        """Get user by email (case-insensitive, trimmed)."""
        normalized = self.normalize_email(email)
        result = await self.db.execute(
            select(User).where(func.lower(User.email) == normalized)
        )
        return result.scalar_one_or_none()
    
    async def get_user_by_id(self, user_id: int) -> Optional[User]:
        """Get user by ID."""
        result = await self.db.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()
    
    async def create_user(self, user_data: UserCreate) -> User:
        """Create a new user. Auto-assigns ADMIN when bootstrap is explicitly enabled."""
        settings = get_settings()
        normalized_email = self.normalize_email(user_data.email)
        admin_email = self.normalize_email(settings.admin_email) if settings.admin_email else ""
        is_admin = (
            settings.allow_admin_bootstrap
            and bool(admin_email)
            and normalized_email == admin_email
        )

        hashed_password = get_password_hash(user_data.password)
        user = User(
            email=normalized_email,
            password_hash=hashed_password,
            full_name=user_data.full_name,
            role=UserRole.ADMIN.value if is_admin else UserRole.USER.value,
        )
        self.db.add(user)
        await self.db.commit()
        await self.db.refresh(user)
        return user

    
    async def authenticate_user(self, email: str, password: str) -> Optional[User]:
        """Authenticate user with email and password."""
        user = await self.get_user_by_email(email)
        if not user:
            return None
        if not verify_password(password, user.password_hash):
            return None
        if not user.is_active:
            return None

        # Bootstrap: promote only when explicitly enabled
        settings = get_settings()
        admin_email = self.normalize_email(settings.admin_email) if settings.admin_email else ""
        if (
            settings.allow_admin_bootstrap
            and admin_email
            and self.normalize_email(user.email) == admin_email
            and user.role != UserRole.ADMIN.value
        ):
            user.role = UserRole.ADMIN.value
            await self.db.commit()
            await self.db.refresh(user)

        # Emit login log
        await LogService(self.db).log(action=USER_LOGIN, user_id=user.id)

        return user

    async def revoke_tokens(self, user: User) -> User:
        """Invalidate all existing access and refresh tokens for user."""
        await self.db.execute(
            update(User)
            .where(User.id == user.id)
            .values(
                token_version=User.token_version + 1,
                refresh_version=User.refresh_version + 1,
            )
        )
        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def rotate_refresh_version(self, user: User, expected_rv: Optional[int]) -> Optional[User]:
        """Atomically advance refresh_version to enforce single-use refresh tokens."""
        stmt = update(User).where(User.id == user.id)
        if expected_rv is not None:
            stmt = stmt.where(User.refresh_version == expected_rv)
        else:
            stmt = stmt.where(User.refresh_version == 1)
        result = await self.db.execute(
            stmt.values(refresh_version=User.refresh_version + 1)
        )
        if result.rowcount == 0:
            await self.db.rollback()
            return None
        await self.db.commit()
        await self.db.refresh(user)
        return user

