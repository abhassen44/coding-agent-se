'use client';

import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface VectorCloudProps {
    pulse?: boolean;
}

function FibonacciVectorPoints({ pulse = false }: VectorCloudProps) {
    const pointsRef = useRef<THREE.Points>(null);

    const { positions, colors } = useMemo(() => {
        const count = 240;
        const pos = new Float32Array(count * 3);
        const col = new Float32Array(count * 3);
        const palette = [
            new THREE.Color('#F2F0EA'),
            new THREE.Color('#C2EAE0'),
            new THREE.Color('#8A8985'),
        ];

        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        for (let i = 0; i < count; i++) {
            const y = 1 - (i / (count - 1)) * 2;
            const radius = Math.sqrt(1 - y * y);
            const theta = goldenAngle * i;
            const shell = 1.15 + (i % 5) * 0.14;
            pos[i * 3] = Math.cos(theta) * radius * shell;
            pos[i * 3 + 1] = y * shell;
            pos[i * 3 + 2] = Math.sin(theta) * radius * shell;

            const c = palette[i % palette.length];
            col[i * 3] = c.r;
            col[i * 3 + 1] = c.g;
            col[i * 3 + 2] = c.b;
        }
        return { positions: pos, colors: col };
    }, []);

    useFrame((state, delta) => {
        if (!pointsRef.current) return;
        const speed = pulse ? 0.55 : 0.18;
        pointsRef.current.rotation.y += delta * speed;
        pointsRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.35) * 0.18;
    });

    return (
        <points ref={pointsRef}>
            <bufferGeometry>
                <bufferAttribute attach="attributes-position" args={[positions, 3]} />
                <bufferAttribute attach="attributes-color" args={[colors, 3]} />
            </bufferGeometry>
            <pointsMaterial
                size={0.075}
                vertexColors
                transparent
                opacity={0.9}
                sizeAttenuation
                blending={THREE.AdditiveBlending}
                depthWrite={false}
            />
        </points>
    );
}

export default function VectorCloud3DCanvas({ pulse = false }: VectorCloudProps) {
    return (
        <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [0, 0, 4.1], fov: 42 }}
            gl={{ alpha: true, antialias: true }}
            style={{ background: 'transparent' }}
        >
            <FibonacciVectorPoints pulse={pulse} />
        </Canvas>
    );
}
