'use client';

import React, { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface MeshRigProps {
    scrollProgress: number;
}

function IridescentTopologyRig({ scrollProgress }: MeshRigProps) {
    const groupRef = useRef<THREE.Group>(null);
    const wireRef = useRef<THREE.Mesh>(null);
    const ringRef = useRef<THREE.Mesh>(null);

    useFrame((state, delta) => {
        const t = state.clock.getElapsedTime();
        if (groupRef.current) {
            const targetRotY = t * 0.22 + scrollProgress * Math.PI * 1.1 + state.pointer.x * 0.45;
            const targetRotX = Math.sin(t * 0.35) * 0.16 + state.pointer.y * 0.35;
            groupRef.current.rotation.y = THREE.MathUtils.lerp(
                groupRef.current.rotation.y,
                targetRotY,
                Math.min(1, delta * 4.5)
            );
            groupRef.current.rotation.x = THREE.MathUtils.lerp(
                groupRef.current.rotation.x,
                targetRotX,
                Math.min(1, delta * 4.5)
            );
            groupRef.current.position.y = Math.sin(t * 0.9) * 0.08;
        }
        if (wireRef.current) {
            wireRef.current.rotation.z = -t * 0.12;
        }
        if (ringRef.current) {
            ringRef.current.rotation.z = t * 0.35;
        }
    });

    return (
        <group ref={groupRef}>
            {/* Physical obsidian-iridescent glass knot */}
            <mesh scale={0.92}>
                <torusKnotGeometry args={[0.88, 0.26, 180, 32]} />
                <meshPhysicalMaterial
                    color="#0E1430"
                    emissive="#312E81"
                    emissiveIntensity={0.5}
                    metalness={0.35}
                    roughness={0.14}
                    transmission={0.58}
                    thickness={1.4}
                    iridescence={1.0}
                    iridescenceIOR={1.42}
                    clearcoat={1.0}
                    clearcoatRoughness={0.1}
                />
            </mesh>

            {/* Outer geodesic AST topology lattice */}
            <mesh ref={wireRef} scale={1.72}>
                <icosahedronGeometry args={[1, 1]} />
                <meshStandardMaterial
                    color="#22D3EE"
                    emissive="#6366F1"
                    emissiveIntensity={0.65}
                    wireframe
                    transparent
                    opacity={0.28}
                />
            </mesh>

            {/* Orbital rim ring */}
            <mesh ref={ringRef} rotation={[Math.PI / 2.4, 0.2, 0]}>
                <torusGeometry args={[1.65, 0.014, 16, 100]} />
                <meshStandardMaterial
                    color="#34D399"
                    emissive="#22D3EE"
                    emissiveIntensity={0.9}
                    transparent
                    opacity={0.55}
                />
            </mesh>
        </group>
    );
}

export default function TopologyCore3DCanvas({ scrollProgress = 0 }: MeshRigProps) {
    return (
        <Canvas
            dpr={[1, 1.75]}
            camera={{ position: [0, 0, 5.2], fov: 42 }}
            gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
            style={{ background: 'transparent' }}
        >
            <ambientLight intensity={0.45} color="#C7D2FE" />
            <directionalLight position={[4, 5, 4]} intensity={1.8} color="#818CF8" />
            <pointLight position={[-4, -3, 3]} intensity={2.2} color="#22D3EE" />
            <pointLight position={[3, -2, -2]} intensity={1.4} color="#34D399" />
            <IridescentTopologyRig scrollProgress={scrollProgress} />
        </Canvas>
    );
}
