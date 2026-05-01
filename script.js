document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const screens = {
        setup: document.getElementById('setup-screen'),
        camera: document.getElementById('camera-screen'),
        review: document.getElementById('review-screen')
    };
    
    // Setup Screen Elements
    const layoutBtns = document.querySelectorAll('.option-btn');
    const colorBtns = document.querySelectorAll('.color-btn');
    const startBtn = document.getElementById('start-btn');
    const root = document.documentElement;

    // Camera Screen Elements
    const video = document.getElementById('video');
    const captureBtn = document.getElementById('capture-btn');
    const countdownEl = document.getElementById('countdown');
    const flashEl = document.getElementById('flash');
    const currentShotEl = document.getElementById('current-shot');
    const totalShotsEl = document.getElementById('total-shots');
    const backToSetupBtn = document.getElementById('back-to-setup-btn');
    
    // Review Screen Elements
    const resultCanvas = document.getElementById('result-canvas');
    const ctx = resultCanvas.getContext('2d');
    const retakeBtn = document.getElementById('retake-btn');
    const downloadBtn = document.getElementById('download-btn');
    const captureCanvas = document.getElementById('capture-canvas');
    const captureCtx = captureCanvas.getContext('2d');

    // State
    let config = {
        layout: 8, // 4 or 8
        color: '#ffb3ba'
    };
    let stream = null;
    let photos = [];
    let isCapturing = false;

    // --- SETUP SCREEN LOGIC ---

    // Layout selection
    layoutBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            layoutBtns.forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            config.layout = parseInt(btn.dataset.layout);
        });
    });

    // Color selection
    colorBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            colorBtns.forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            config.color = btn.dataset.color;
            // Update CSS variable for primary color theme
            root.style.setProperty('--primary-color', config.color);
        });
    });

    startBtn.addEventListener('click', async () => {
        const hasCamera = await initCamera();
        if (hasCamera) {
            photos = [];
            currentShotEl.textContent = '1';
            totalShotsEl.textContent = config.layout;
            switchScreen('camera');
        }
    });

    backToSetupBtn.addEventListener('click', () => {
        stopCamera();
        switchScreen('setup');
    });

    // --- CAMERA SCREEN LOGIC ---

    async function initCamera() {
        try {
            stream = await navigator.mediaDevices.getUserMedia({ 
                video: { 
                    facingMode: "user",
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                }, 
                audio: false 
            });
            video.srcObject = stream;
            return true;
        } catch (err) {
            console.error("Error accessing camera: ", err);
            alert("Could not access camera. Please make sure you have a camera connected and have granted permissions.");
            return false;
        }
    }

    function stopCamera() {
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }
    }

    captureBtn.addEventListener('click', () => {
        if (isCapturing) return;
        takeSequence();
    });

    async function takeSequence() {
        isCapturing = true;
        captureBtn.disabled = true;

        for (let i = photos.length; i < config.layout; i++) {
            currentShotEl.textContent = i + 1;
            
            // 3 second countdown
            for (let count = 3; count > 0; count--) {
                countdownEl.textContent = count;
                countdownEl.classList.remove('hidden');
                
                // Trigger animation reset
                countdownEl.classList.remove('animate');
                void countdownEl.offsetWidth; // trigger reflow
                countdownEl.classList.add('animate');
                
                await new Promise(r => setTimeout(r, 1000));
            }
            
            countdownEl.classList.add('hidden');
            
            // Take photo
            takePhoto();
            
            // Wait a bit before next shot if not the last one
            if (i < config.layout - 1) {
                await new Promise(r => setTimeout(r, 800));
            }
        }

        // Sequence finished
        isCapturing = false;
        captureBtn.disabled = false;
        stopCamera();
        generateComposite();
        switchScreen('review');
    }

    function takePhoto() {
        // Flash effect
        flashEl.classList.remove('flash');
        void flashEl.offsetWidth;
        flashEl.classList.add('flash');

        // Set capture canvas size to match video aspect ratio exactly
        const videoWidth = video.videoWidth;
        const videoHeight = video.videoHeight;
        
        // We want a 4:3 crop for standard photobooth look
        const targetRatio = 4 / 3;
        const videoRatio = videoWidth / videoHeight;
        
        let drawWidth = videoWidth;
        let drawHeight = videoHeight;
        let startX = 0;
        let startY = 0;

        if (videoRatio > targetRatio) {
            // Video is wider, crop width
            drawWidth = videoHeight * targetRatio;
            startX = (videoWidth - drawWidth) / 2;
        } else {
            // Video is taller, crop height
            drawHeight = videoWidth / targetRatio;
            startY = (videoHeight - drawHeight) / 2;
        }

        // Standardize output size to ensure consistent high quality
        captureCanvas.width = 800;
        captureCanvas.height = 600;

        // Draw flipped (mirror effect)
        captureCtx.save();
        captureCtx.translate(captureCanvas.width, 0);
        captureCtx.scale(-1, 1);
        
        captureCtx.drawImage(
            video, 
            startX, startY, drawWidth, drawHeight, // Source crop
            0, 0, captureCanvas.width, captureCanvas.height // Destination
        );
        captureCtx.restore();

        // Save data URL
        photos.push(captureCanvas.toDataURL('image/jpeg', 0.9));
    }

    // --- COMPOSITING & REVIEW LOGIC ---

    function generateComposite() {
        // Photo strip dimensions and spacing
        const photoWidth = 600;
        const photoHeight = 450;
        const padding = 40; // Side padding
        const gap = 20; // Gap between photos
        const topPadding = 60;
        const bottomPadding = 180; // Extra room for text at bottom

        let columns = 1;
        let rows = config.layout;
        
        if (config.layout === 8) {
            columns = 2;
            rows = 4;
        }

        const stripWidth = (photoWidth * columns) + (padding * 2) + (gap * (columns - 1));
        const stripHeight = topPadding + bottomPadding + (rows * photoHeight) + ((rows - 1) * gap);

        // Setup Result Canvas
        resultCanvas.width = stripWidth;
        resultCanvas.height = stripHeight;

        // Draw Background
        ctx.fillStyle = config.color;
        ctx.fillRect(0, 0, stripWidth, stripHeight);

        // Optional: Add subtle pattern/texture to background
        drawCutePattern(ctx, stripWidth, stripHeight);

        // Load and draw all photos
        const loadPromises = photos.map((dataUrl, index) => {
            return new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                    const col = index % columns;
                    const row = Math.floor(index / columns);
                    
                    const x = padding + (col * (photoWidth + gap));
                    const y = topPadding + (row * (photoHeight + gap));
                    
                    // Draw white border behind photo
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(x - 5, y - 5, photoWidth + 10, photoHeight + 10);
                    
                    // Draw photo
                    ctx.drawImage(img, x, y, photoWidth, photoHeight);
                    
                    // Optional: draw subtle shadow/inner border
                    ctx.strokeStyle = 'rgba(0,0,0,0.1)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(x, y, photoWidth, photoHeight);

                    resolve();
                };
                img.src = dataUrl;
            });
        });

        Promise.all(loadPromises).then(() => {
            // Draw text/branding at the bottom
            drawBranding(ctx, stripWidth, stripHeight, bottomPadding);
        });
    }

    function drawCutePattern(ctx, width, height) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
        
        // Simple polka dot pattern
        const spacing = 40;
        for (let x = 0; x < width; x += spacing) {
            for (let y = 0; y < height; y += spacing) {
                // Offset every other row
                const xOffset = (Math.floor(y / spacing) % 2 === 0) ? 0 : spacing / 2;
                ctx.beginPath();
                ctx.arc(x + xOffset, y, 3, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
    }

    function drawBranding(ctx, width, height, bottomSpace) {
        ctx.save();
        
        // Title Text
        ctx.fillStyle = '#2c3e50';
        ctx.textAlign = 'center';
        
        // Add custom font (Pacifico simulation)
        // We use a fallback font just in case it's not loaded, but canvas uses system fonts
        ctx.font = 'bold 50px "Pacifico", cursive, sans-serif';
        const textY = height - (bottomSpace / 2) + 10;
        ctx.fillText('Riand Photobooth', width / 2, textY);

        // Date text
        ctx.font = '20px "Outfit", sans-serif';
        ctx.fillStyle = 'rgba(44, 62, 80, 0.6)';
        const dateStr = new Date().toLocaleDateString('en-US', { 
            year: 'numeric', month: 'long', day: 'numeric' 
        });
        ctx.fillText(dateStr, width / 2, textY + 40);

        // Draw small stars/sparkles
        drawSparkle(ctx, width / 2 - 220, textY - 15);
        drawSparkle(ctx, width / 2 + 220, textY - 15);

        ctx.restore();
    }

    function drawSparkle(ctx, x, y) {
        ctx.fillStyle = '#ffce00'; // Gold yellow
        ctx.beginPath();
        ctx.moveTo(x, y - 15);
        ctx.quadraticCurveTo(x, y, x + 15, y);
        ctx.quadraticCurveTo(x, y, x, y + 15);
        ctx.quadraticCurveTo(x, y, x - 15, y);
        ctx.quadraticCurveTo(x, y, x, y - 15);
        ctx.fill();
    }

    retakeBtn.addEventListener('click', async () => {
        photos = [];
        const hasCamera = await initCamera();
        if (hasCamera) {
            currentShotEl.textContent = '1';
            switchScreen('camera');
        } else {
            switchScreen('setup');
        }
    });

    downloadBtn.addEventListener('click', () => {
        const link = document.createElement('a');
        link.download = `photobooth-${Date.now()}.png`;
        link.href = resultCanvas.toDataURL('image/png');
        link.click();
        
        // Confetti effect could go here
    });

    // --- UTILS ---

    function switchScreen(screenName) {
        Object.values(screens).forEach(screen => {
            screen.classList.remove('active');
        });
        screens[screenName].classList.add('active');
    }
});
