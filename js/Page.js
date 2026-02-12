import * as THREE from 'three';

export class Page {
    constructor(width, height, segments, index) {
        this.width = width;
        this.height = height;
        this.index = index;

        // State
        this.angle = 0;
        this.currentAngle = 0;
        this.isFlipped = false;

        // Geometry
        // Pivot at left: translate x by width/2
        const geometry = new THREE.PlaneGeometry(width, height, segments, segments);
        geometry.translate(width / 2, 0, 0);

        // Custom Shader Material for Bending
        const vertexShader = `
            uniform float uAngle;
            uniform float uBend; // 0 = flat, > 0 = curled (1/Radius)
            
            varying vec2 vUv;
            varying vec3 vNormal;
            varying vec3 vPos;
            
            // Rotation matrix around Y axis
            mat3 rotateY(float angle) {
                float s = sin(angle);
                float c = cos(angle);
                return mat3(
                    c, 0.0, s,
                    0.0, 1.0, 0.0,
                    -s, 0.0, c
                );
            }

            void main() {
                vUv = uv;
                vec3 pos = position;
                
                // CYLINDER WRAP DEFORMATION
                // We wrap the page around a cylinder tangent to the spine.
                // The spine is at x=0.
                
                // If uBend is 0, we just rotate rigidly by uAngle.
                // If uBend > 0, we curl.
                
                // We assume the page is being flipped from right to left.
                // The global rotation is handled by rotateY(uAngle).
                // The curl adds a deviation.
                
                // Actually, a better model for a flip is:
                // The whole page rotates by uAngle.
                // AND we add a curl that depends on how "loose" the page is.
                
                // Let's stick to the simplest effective method:
                // 1. Rigid rotation of the whole page (spine based).
                // 2. Add 'lag' rotation to vertices based on distance from spine.
                
                // Cylinder Method:
                // x is the distance along the paper.
                // We map x to a circular arc.
                // arc_length = x
                // angle_on_cylinder = x / R = x * uBend
                
                // new_x = R * sin(angle_on_cylinder) = sin(x * uBend) / uBend
                // new_z = R * (1 - cos(angle_on_cylinder)) = (1 - cos(x * uBend)) / uBend
                
                // We apply this deformation in LOCAL space before rotating the whole page.
                
                float x = pos.x;
                
                // Only curl if bend > 0.001 to avoid div by zero
                if (abs(uBend) > 0.001) {
                    float alpha = x * uBend;
                    
                    // Deformed position
                    pos.x = sin(alpha) / uBend;
                    pos.z = (1.0 - cos(alpha)) / uBend;
                    
                    // Recalc normal (tangent rotation)
                    // The surface normal rotates by alpha around Y
                    vec3 n = normal;
                    n = rotateY(-alpha) * n; // -alpha because of the way we defined curl
                    vNormal = n;
                } else {
                    vNormal = normal;
                }
                
                // Now apply the global rigid text rotation
                // BUT, if we curl, the page effective end moves closer to spine.
                // We need to rotate the whole assembly.
                
                pos = rotateY(uAngle) * pos;
                vNormal = rotateY(uAngle) * vNormal;

                vec4 modelPosition = modelMatrix * vec4(pos, 1.0);
                vec4 viewPosition = viewMatrix * modelPosition;
                vec4 projectedPosition = projectionMatrix * viewPosition;

                gl_Position = projectedPosition;
                vPos = modelPosition.xyz;
            }
        `;

        const fragmentShader = `
            uniform sampler2D mapFront;
            uniform sampler2D mapBack;
            varying vec2 vUv;
            varying vec3 vNormal;
            
            void main() {
                // Basic lighting
                vec3 lightDir = normalize(vec3(0.5, 0.8, 1.0));
                float diff = max(dot(vNormal, lightDir), 0.0);
                
                // Ambient
                vec3 ambient = vec3(0.3);
                
                // Specular
                vec3 viewDir = normalize(vec3(0.0, 0.0, 10.0)); // Approximate camera
                vec3 reflectDir = reflect(-lightDir, vNormal);
                float spec = pow(max(dot(viewDir, reflectDir), 0.0), 32.0) * 0.1;
                
                vec3 light = ambient + vec3(diff) + vec3(spec);
                
                vec4 texColor;
                if (gl_FrontFacing) {
                    texColor = texture2D(mapFront, vUv);
                } else {
                    texColor = texture2D(mapBack, vec2(1.0 - vUv.x, vUv.y));
                }
                
                gl_FragColor = vec4(texColor.rgb * light, 1.0);
            }
        `;

        this.material = new THREE.ShaderMaterial({
            vertexShader: vertexShader,
            fragmentShader: fragmentShader,
            uniforms: {
                uAngle: { value: 0 },
                uTime: { value: 0 },
                uBend: { value: 0 },
                mapFront: { value: new THREE.Texture() }, // placeholder
                mapBack: { value: new THREE.Texture() }
            },
            side: THREE.DoubleSide
        });

        this.mesh = new THREE.Mesh(geometry, this.material);
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;

        // Z-fighting prevention
        this.mesh.position.z = -index * 0.01;
    }

    async loadTextures(frontSrc, backSrc) {
        const loader = new THREE.TextureLoader();

        if (frontSrc) {
            const tex = await loader.loadAsync(frontSrc);
            tex.colorSpace = THREE.SRGBColorSpace;
            this.material.uniforms.mapFront.value = tex;
        }

        if (backSrc) {
            const tex2 = await loader.loadAsync(backSrc);
            tex2.colorSpace = THREE.SRGBColorSpace;
            tex2.wrapS = THREE.RepeatWrapping;
            this.material.uniforms.mapBack.value = tex2;
        } else if (frontSrc) {
            // Use front as fallback for back ? Or white?
            // Let's use front but maybe darker?
            this.material.uniforms.mapBack.value = this.material.uniforms.mapFront.value;
        }
    }

    setAngle(angle) {
        // angle is 0 to -PI
        this.material.uniforms.uAngle.value = angle;
    }

    update(dt) {
        // Animation logic handled by Book or external tween
    }
}
