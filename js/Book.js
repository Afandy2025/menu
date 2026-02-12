import * as THREE from 'three';
import { Page } from './Page.js';

export class Book {
    constructor(scene) {
        this.scene = scene;
        this.pages = [];
        this.currentPageIndex = 0; // 0 means cover is closed (or open at start). Let's say 0 is "before first page"

        // Configuration
        // Configuration
        // A4 Paper: 210mm x 297mm
        // Let's use 2.1 x 2.97 units to keep scene scale reasonable
        this.pageWidth = 2.1;
        this.pageHeight = 2.97;
        this.pageSegments = 40; // Higher segments for smoother bend

        this.init();
    }

    async init() {
        // Define images
        // We will map them to Front/Back pairs
        // Image 1 = Front of Leaf 1
        // Image 2 = Back of Leaf 1
        // Image 3 = Front of Leaf 2
        // Image 4 = Back of Leaf 2
        // Image 5 = Front of Leaf 3

        // Note: encodeURI is important for non-ASCII filenames
        const imagePaths = [
            'pages/' + encodeURIComponent('عصير_Page_1.png'),
            'pages/' + encodeURIComponent('عصير_Page_2.png'),
            'pages/' + encodeURIComponent('عصير_Page_3.png'),
            'pages/' + encodeURIComponent('عصير_Page_4.png'),
            'pages/' + encodeURIComponent('عصير_Page_5.png'),
        ];

        // Create Page Objects
        // Leaf 1
        await this.addPage(imagePaths[0], imagePaths[1], 0);
        // Leaf 2
        await this.addPage(imagePaths[2], imagePaths[3], 1);
        // Leaf 3
        await this.addPage(imagePaths[4], null, 2);

        // Center the book roughly
        // If the book is closed, it's centered. If open, the spine is center.
        // We handle positions in Page.js

        // Hide loading screen
        const loading = document.getElementById('loading');
        if (loading) loading.style.opacity = 0;
    }

    async addPage(frontSrc, backSrc, index) {
        const page = new Page(this.pageWidth, this.pageHeight, this.pageSegments, index);
        await page.loadTextures(frontSrc, backSrc);
        this.scene.add(page.mesh);
        this.pages.push(page);
    }

    /* ─── Audio ─── */
    initAudio() {
        if (!this.audioCtx) this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }

    playFlipSound() {
        this.initAudio();
        const ctx = this.audioCtx;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        // Simple "whoosh" noise
        const bufferSize = ctx.sampleRate * 0.3; // 0.3 sec
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            // Decaying noise
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
        }

        const noise = ctx.createBufferSource();
        noise.buffer = buffer;

        // Filter
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, t);
        filter.frequency.exponentialRampToValueAtTime(100, t + 0.3);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        gain.gain.setValueAtTime(0.5, t);
        gain.gain.exponentialRampToValueAtTime(0.01, t + 0.3);

        noise.start();
    }

    startDragSound() {
        this.initAudio();
        if (this.dragOsc) return;

        const ctx = this.audioCtx;
        // Pink noise or Brown noise for paper drag
        const bufferSize = ctx.sampleRate * 2.0;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            data[i] = (lastOut + (0.02 * white)) / 1.02;
            lastOut = data[i];
            data[i] *= 3.5; // Compenstate for gain
        }

        this.dragNode = ctx.createBufferSource();
        this.dragNode.buffer = buffer;
        this.dragNode.loop = true;

        this.dragGain = ctx.createGain();
        this.dragGain.gain.value = 0.0;

        // Filter to make it sound like paper
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 800;
        filter.Q.value = 1;

        this.dragNode.connect(filter);
        filter.connect(this.dragGain);
        this.dragGain.connect(ctx.destination);

        this.dragNode.start();
    }

    stopDragSound() {
        if (this.dragNode) {
            this.dragGain.gain.linearRampToValueAtTime(0, this.audioCtx.currentTime + 0.1);
            this.dragNode.stop(this.audioCtx.currentTime + 0.1);
            this.dragNode = null;
            this.dragGain = null;
        }
    }

    updateDragSound(velocity) {
        if (this.dragGain) {
            // Volume depends on speed
            const vol = Math.min(0.3, Math.abs(velocity) * 20.0);
            this.dragGain.gain.setTargetAtTime(vol, this.audioCtx.currentTime, 0.1);
        }
    }

    /* ─── Interaction ─── */

    startDrag(x) {
        this.dragging = true;
        this.startDragSound();
        this.lastDragX = x;

        // Identify which page to drag
        // If x > center, we drag the current top page to left (next)
        // If x < center, we drag the previous page to right (prev)

        this.dragStartX = x;
        this.dragTargetPage = null;
        this.dragDirection = 0; // 1 = Next, -1 = Prev

        // Assuming window width mappings.
        // x is normalized -1 to 1? Or pixels?
        // Let's assume input x is normalized -1 to 1 (0 center)

        if (x > 0) {
            // Dragging from right -> Next
            if (this.currentPageIndex < this.pages.length) {
                this.dragTargetPage = this.pages[this.currentPageIndex];
                this.dragDirection = 1;
            }
        } else {
            // Dragging from left -> Prev
            if (this.currentPageIndex > 0) {
                this.dragTargetPage = this.pages[this.currentPageIndex - 1];
                this.dragDirection = -1;
            }
        }
    }

    onDrag(x) {
        if (!this.dragging || !this.dragTargetPage) return;

        const dx = x - this.lastDragX;
        this.updateDragSound(dx);
        this.lastDragX = x;

        // Normalize x (-1 to 1)
        // Map full width: 
        // x = 1 -> Angle 0
        // x = -1 -> Angle -PI

        // Formula:
        let angle = -Math.PI * (1 - x) * 0.5;

        // Clamp
        angle = Math.max(-Math.PI, Math.min(0, angle));

        this.dragTargetPage.currentAngle = angle;
        this.dragTargetPage.targetAngle = angle; // Temporarily sync

        // Update bend based on drag speed? Or just position
        // recalculate bend in update()
    }

    endDrag() {
        this.dragging = false;
        this.stopDragSound();
        if (!this.dragTargetPage) return;

        // Decide whether to complete flip
        // Threshold: -PI/2
        const angle = this.dragTargetPage.currentAngle;

        if (this.dragDirection === 1) { // Next
            if (angle < -Math.PI / 3) {
                // Complete flip to left
                this.dragTargetPage.targetAngle = -Math.PI;
                this.currentPageIndex++;
                this.playFlipSound();
            } else {
                // Revert to right
                this.dragTargetPage.targetAngle = 0;
            }
        } else { // Prev
            if (angle > -Math.PI * 2 / 3) {
                // Complete flip to right
                this.dragTargetPage.targetAngle = 0;
                this.currentPageIndex--;
                this.playFlipSound();
            } else {
                // Revert to left
                this.dragTargetPage.targetAngle = -Math.PI;
            }
        }

        this.dragTargetPage = null;
    }

    nextPage() {
        if (this.currentPageIndex < this.pages.length) {
            this.playFlipSound();
            this.pages[this.currentPageIndex].targetAngle = -Math.PI;
            this.currentPageIndex++;
        }
    }

    prevPage() {
        if (this.currentPageIndex > 0) {
            this.playFlipSound();
            this.currentPageIndex--;
            this.pages[this.currentPageIndex].targetAngle = 0;
        }
    }

    update() {
        this.pages.forEach(page => {
            // Only update animation if NOT being dragged (or we can animate towards drag target)
            // Ideally if dragging, targetAngle == currentAngle (set in onDrag)

            // Smooth lerp for angle
            // We animate the 'currentAngle' property on the page instance
            // and pass it to the shader via setAngle

            const diff = page.targetAngle - page.currentAngle;

            // If dragging, we want immediate response or very fast lerp
            const lerpSpeed = this.dragging && page === this.dragTargetPage ? 0.5 : 0.08;

            if (Math.abs(diff) > 0.001) {
                // Elastic ease out or simple lerp?
                // Simple lerp for now
                page.currentAngle += diff * lerpSpeed;

                page.setAngle(page.currentAngle);

                // Z-index trickery:
                // While flipping, z should be higher than everything else
                // page.mesh.position.z = 0.5 + Math.sin(page.currentAngle) * 0.1; 
                // Actually, simple Z sorting logic:
                // If flipping, bring to front

                // Logic:
                // Stack on right: Z decreases with index (0 is top)
                // Stack on left: Z increases with index (0 is bottom)

                // We need to calculate precise Z based on angle to avoid fighting.


                // Angle -PI: Z = - (total - index) * 0.01

                // Interpolate Z ??
                // Let's keep it simple for now, the shader-based depth offset is usually cleaner.


                // Calculate dynamic bend
                // Max bend at -PI/2 (mid flip)
                // Bend should be 0 at 0 and -PI

                const bendFactor = Math.sin(page.currentAngle) * 0.15; // Negative because sin is negative

                // Pass to shader
                if (page.material.uniforms.uBend) {
                    page.material.uniforms.uBend.value = bendFactor;
                }

                page.setAngle(page.currentAngle);

                // Dynamic Z during flip:
                let baseZ = 0;
                if (page.currentAngle > -Math.PI / 2) {
                    // Right side
                    baseZ = -page.index * 0.005;
                } else {
                    // Left side
                    baseZ = -(this.pages.length - 1 - page.index) * 0.005;
                }

                // Add arc height
                const arc = Math.abs(Math.sin(page.currentAngle)) * 1.5;
                // Just use the arc to bring it forward significantly

                page.mesh.position.z = baseZ + arc + 0.1; // Ensure it clears others

            } else {
                page.currentAngle = page.targetAngle;
                page.setAngle(page.currentAngle);
                if (page.material.uniforms.uBend) page.material.uniforms.uBend.value = 0; // Flatten

                // Final Z settle
                if (page.currentAngle > -1) { // Right
                    page.mesh.position.z = -page.index * 0.005;
                } else { // Left
                    page.mesh.position.z = -(this.pages.length - 1 - page.index) * 0.005;
                }
            }
        });
    }
}
