import * as THREE from 'three';
import { Book } from './Book.js';

class App {
    constructor() {
        this.container = document.getElementById('canvas-container');
        this.loading = document.getElementById('loading');

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x111111);

        this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
        this.camera.position.set(0, 0, 10);
        this.camera.lookAt(0, 0, 0);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.container.appendChild(this.renderer.domElement);

        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
        this.scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 1.5); // Boost intensity
        dirLight.position.set(5, 10, 7);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 2048; // Better shadow quality
        dirLight.shadow.mapSize.height = 2048;
        this.scene.add(dirLight);

        // Spot light for focus
        const spotLight = new THREE.SpotLight(0xffaa55, 1.0); // Boost intensity
        spotLight.position.set(0, 8, 0);
        spotLight.angle = Math.PI / 3; // Wider angle
        spotLight.penumbra = 0.5;
        this.scene.add(spotLight);

        // Table / Floor
        const planeGeometry = new THREE.CircleGeometry(15, 64);
        const planeMaterial = new THREE.MeshStandardMaterial({
            color: 0x0a0a0f,
            roughness: 0.8,
            metalness: 0.2
        });
        const plane = new THREE.Mesh(planeGeometry, planeMaterial);
        plane.rotation.x = -Math.PI / 2;
        plane.position.y = -0.5;
        plane.receiveShadow = true;
        this.scene.add(plane);

        // Book
        this.book = new Book(this.scene);

        // Initial fit
        this.fitCameraToBook();

        // Event Listeners
        window.addEventListener('resize', this.onResize.bind(this));

        // Interaction
        this.isDragging = false;
        this.startMouse = new THREE.Vector2();

        window.addEventListener('pointerdown', this.onPointerDown.bind(this));
        window.addEventListener('pointermove', this.onPointerMove.bind(this));
        window.addEventListener('pointerup', this.onPointerUp.bind(this));

        // Start Loop
        this.animate();
    }

    fitCameraToBook() {
        // Book Dimensions (Open A4)
        // Width = 2 * 2.1 = 4.2
        // Height = 2.97
        const bookW = 4.2;
        const bookH = 2.97;

        // Add minimal padding
        const padding = 1.1; // 10% padding

        const aspect = window.innerWidth / window.innerHeight;
        const vFov = this.camera.fov * (Math.PI / 180);

        // Calculate distance needed
        // fit height
        let distH = (bookH * padding) / (2 * Math.tan(vFov / 2));

        // fit width
        // visible height at distance d is 2 * d * tan(fov/2)
        // visible width is height * aspect
        // we need visible width > bookW * padding
        // 2 * d * tan(fov/2) * aspect > bookW * padding
        // d > (bookW * padding) / (2 * tan(fov/2) * aspect)
        let distW = (bookW * padding) / (2 * Math.tan(vFov / 2) * aspect);

        // Choose max distance to fit both
        let dist = Math.max(distH, distW);

        this.camera.position.set(0, 0, dist);
        this.camera.lookAt(0, 0, 0);
    }

    onResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.fitCameraToBook();
    }

    onPointerDown(e) {
        this.isDragging = true;
        this.startMouse.set(e.clientX, e.clientY);

        // Normalize x from -1 to 1 (screen space)
        const normX = (e.clientX / window.innerWidth) * 2 - 1;
        this.book.startDrag(normX);
    }

    onPointerMove(e) {
        if (!this.isDragging) return;

        const normX = (e.clientX / window.innerWidth) * 2 - 1;
        this.book.onDrag(normX);
    }

    onPointerUp(e) {
        if (!this.isDragging) return;
        this.isDragging = false;

        this.book.endDrag();
    }

    animate() {
        requestAnimationFrame(this.animate.bind(this));

        if (this.book) this.book.update();

        this.renderer.render(this.scene, this.camera);
    }
}

// Init
window.onload = () => {
    new App();
};
