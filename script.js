document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const screens = {
        setup: document.getElementById('setup-screen'),
        camera: document.getElementById('camera-screen'),
        review: document.getElementById('review-screen')
    };
    
    // Setup Screen Elements
    const themeBtns = document.querySelectorAll('#theme-options .option-btn');
    const layoutBtns = document.querySelectorAll('#layout-options .option-btn');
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
    const downloadLiveBtn = document.getElementById('download-live-btn');
    const captureCanvas = document.getElementById('capture-canvas');
    const captureCtx = captureCanvas.getContext('2d');
    
    // Customization Elements
    const colorPicker = document.getElementById('custom-color-picker');
    const emotesList = document.querySelectorAll('.emote-item');
    const canvasWrapper = document.getElementById('canvas-wrapper');

    // State
    let config = {
        theme: 'pastel', // 'pastel' or 'newspaper'
        layout: 8, // 1, 4, or 8
        color: '#ffb3ba'
    };
    let stream = null;
    let photos = []; // Array of blob URLs for videos
    let videoElements = []; // Array of <video> DOM elements for playback
    let isCapturing = false;
    let renderLoopId = null;
    
    // Live Photo State
    let mediaRecorder = null;
    let recordedChunks = [];
    let livePhotoUrl = null;
    
    // Emote State
    let draggedEmote = null;

    // --- SETUP SCREEN LOGIC ---

    // Theme selection
    themeBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            themeBtns.forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            config.theme = btn.dataset.theme;
        });
    });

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
            videoElements.forEach(v => { v.pause(); v.src = ''; });
            videoElements = [];
            if (renderLoopId) cancelAnimationFrame(renderLoopId);
            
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
            
            // Start recording 3 seconds of video for this slot
            let slotChunks = [];
            let slotRecorder = null;
            let slotOptions = {};
            let videoFallbackStr = null;
            
            try {
                // Let the browser choose its native format to prevent Safari from crashing on forced mp4
                if (MediaRecorder.isTypeSupported('video/mp4')) {
                    slotOptions = { mimeType: 'video/mp4' };
                } else if (MediaRecorder.isTypeSupported('video/webm')) {
                    slotOptions = { mimeType: 'video/webm' };
                }
                
                // Fallback to empty options if initialization fails
                try {
                    slotRecorder = new MediaRecorder(stream, slotOptions);
                } catch (e) {
                    slotRecorder = new MediaRecorder(stream);
                }

                slotRecorder.ondataavailable = e => {
                    if (e.data.size > 0) slotChunks.push(e.data);
                };
                slotRecorder.start();
            } catch (err) {
                console.warn("Slot recording failed, will fallback to static image", err);
            }
            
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
            
            // Capture a static frame just in case as fallback
            captureCanvas.width = 800;
            captureCanvas.height = 600;
            captureCtx.save();
            captureCtx.translate(captureCanvas.width, 0);
            captureCtx.scale(-1, 1);
            captureCtx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
            captureCtx.restore();
            videoFallbackStr = captureCanvas.toDataURL('image/jpeg', 0.9);
            
            if (slotRecorder && slotRecorder.state !== 'inactive') {
                slotRecorder.stop();
                await new Promise(r => slotRecorder.onstop = r);
                const blob = new Blob(slotChunks, { type: slotOptions.mimeType || 'video/mp4' });
                photos.push(URL.createObjectURL(blob));
            } else {
                // If recorder failed, push the static image so it's not empty
                photos.push(videoFallbackStr);
            }
            
            // Flash effect
            flashEl.classList.remove('flash');
            void flashEl.offsetWidth;
            flashEl.classList.add('flash');
            
            // Wait a bit before next shot if not the last one
            if (i < config.layout - 1) {
                await new Promise(r => setTimeout(r, 800));
            }
        }

        // Sequence finished
        isCapturing = false;
        captureBtn.disabled = false;
        
        stopCamera();
        
        // Reset Customizations
        colorPicker.value = config.color;
        document.querySelectorAll('.placed-emote').forEach(el => el.remove());
        
        prepareReview();
        switchScreen('review');
    }

    // takePhoto is removed since we record video directly

    // --- COMPOSITING & REVIEW LOGIC ---

    function prepareReview() {
        // Load videos for playback
        videoElements = photos.map(url => {
            // Check if it's a fallback static image or video
            if (url.startsWith('data:image')) {
                const img = new Image();
                img.src = url;
                return img; // We return an Image object instead of a Video
            } else {
                const v = document.createElement('video');
                v.src = url;
                v.muted = true;
                v.defaultMuted = true; // Required for strict Safari auto-play
                v.loop = true;
                v.autoplay = true;
                v.playsInline = true;
                
                // Set low quality for smoother parallel playback on mobile
                v.playbackRate = 1.0; 
                
                v.play().catch(e => console.warn("Auto-play prevented", e));
                return v;
            }
        });
        
        downloadLiveBtn.classList.remove('hidden');
        renderLoopId = requestAnimationFrame(renderCanvasLoop);
    }

    let lastRenderTime = 0;

    function renderCanvasLoop(time) {
        // Schedule next frame immediately
        renderLoopId = requestAnimationFrame(renderCanvasLoop);

        // Throttle to ~30 FPS to save CPU, especially on mobile/Safari
        if (time - lastRenderTime < 33) return; 
        lastRenderTime = time;

        // Photo strip dimensions and spacing
        const photoWidth = 600;
        const photoHeight = 450;
        const padding = 40; // Side padding
        const gap = 20; // Gap between photos
        let topPadding = config.theme === 'newspaper' ? 180 : 60;
        const bottomPadding = 180;

        let columns = 1;
        let rows = config.layout;
        
        if (config.layout === 8) {
            columns = 2;
            rows = 4;
        }

        const stripWidth = (photoWidth * columns) + (padding * 2) + (gap * (columns - 1));
        const stripHeight = topPadding + bottomPadding + (rows * photoHeight) + ((rows - 1) * gap);

        // Setup Result Canvas if not already right size
        if (resultCanvas.width !== stripWidth) {
            resultCanvas.width = stripWidth;
            resultCanvas.height = stripHeight;
        }

        // Draw Background
        if (config.theme === 'newspaper') {
            ctx.fillStyle = '#f4f4f0'; // off-white paper
            ctx.fillRect(0, 0, stripWidth, stripHeight);
            drawNewspaperHeader(ctx, stripWidth, stripHeight);
        } else {
            ctx.fillStyle = config.color;
            ctx.fillRect(0, 0, stripWidth, stripHeight);
            drawCutePattern(ctx, stripWidth, stripHeight);
            drawBranding(ctx, stripWidth, stripHeight, bottomPadding);
        }

        // Draw photos/videos
        videoElements.forEach((v, index) => {
            const col = index % columns;
            const row = Math.floor(index / columns);
            
            const x = padding + (col * (photoWidth + gap));
            const y = topPadding + (row * (photoHeight + gap));
            
            // Draw white border behind photo
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(x - 5, y - 5, photoWidth + 10, photoHeight + 10);
            
            // Draw video frame
            if (config.theme === 'newspaper') {
                ctx.filter = 'grayscale(100%) contrast(1.2)';
            }
            
            // Flip video/image horizontally for mirror effect
            ctx.save();
            ctx.translate(x + photoWidth, y);
            ctx.scale(-1, 1);
            
            // Render either video or static fallback image
            const isVideo = v instanceof HTMLVideoElement;
            const isReady = isVideo ? v.readyState >= 2 : v.complete;
            
            if (isReady) { // Have enough data to draw
                const sourceWidth = isVideo ? v.videoWidth : v.width;
                const sourceHeight = isVideo ? v.videoHeight : v.height;
                
                // Calculate crop to fit 4:3
                const vRatio = sourceWidth / sourceHeight;
                const targetRatio = photoWidth / photoHeight;
                let sx = 0, sy = 0, sw = sourceWidth, sh = sourceHeight;
                if (vRatio > targetRatio) {
                    sw = sh * targetRatio;
                    sx = (sourceWidth - sw) / 2;
                } else {
                    sh = sw / targetRatio;
                    sy = (sourceHeight - sh) / 2;
                }
                
                // Draw Image with image smoothing for better quality
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = 'high';
                ctx.drawImage(v, sx, sy, sw, sh, 0, 0, photoWidth, photoHeight);
            } else if (isVideo) {
                // If video isn't ready yet, attempt to call play() again to trigger loading
                v.play().catch(()=> { /* silent */ });
            }
            ctx.restore();
            ctx.filter = 'none';
            
            // Optional: draw subtle shadow/inner border
            ctx.strokeStyle = 'rgba(0,0,0,0.2)';
            ctx.lineWidth = 1;
            ctx.strokeRect(x, y, photoWidth, photoHeight);
        });
        
        // If we are currently recording the live stream, we should draw emotes directly to canvas
        if (isExportingLive) {
            drawPlacedEmotesToCanvas();
        }
    }

    function drawNewspaperHeader(ctx, width, height) {
        ctx.save();
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        
        // Headline
        ctx.font = 'bold 80px "Times New Roman", serif';
        ctx.fillText('THE DAILY BOOTH', width / 2, 100);
        
        // Sub-header line
        ctx.beginPath();
        ctx.moveTo(40, 130);
        ctx.lineTo(width - 40, 130);
        ctx.lineWidth = 4;
        ctx.stroke();
        
        ctx.beginPath();
        ctx.moveTo(40, 138);
        ctx.lineTo(width - 40, 138);
        ctx.lineWidth = 1;
        ctx.stroke();
        
        // Date & Issue
        ctx.font = 'bold 20px "Times New Roman", serif';
        ctx.textAlign = 'left';
        const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        ctx.fillText(`Vol. 1 — ${dateStr}`, 40, 160);
        ctx.textAlign = 'right';
        ctx.fillText('PRICE: PRICELESS', width - 40, 160);
        
        ctx.beginPath();
        ctx.moveTo(40, 170);
        ctx.lineTo(width - 40, 170);
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // Bottom text
        const textY = height - 90;
        ctx.textAlign = 'center';
        ctx.font = 'bold 50px "Times New Roman", serif';
        ctx.fillText('BREAKING NEWS!', width / 2, textY);
        
        ctx.font = '24px "Times New Roman", serif';
        ctx.fillText('Local star spotted looking absolutely stunning in recent photobooth session.', width / 2, textY + 40);
        
        ctx.restore();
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

    // --- CUSTOMIZATION LOGIC ---
    let isExportingLive = false;

    colorPicker.addEventListener('input', (e) => {
        config.color = e.target.value;
    });

    // Drag and Drop Emotes
    emotesList.forEach(emote => {
        emote.addEventListener('dragstart', (e) => {
            draggedEmote = e.target.textContent;
            e.dataTransfer.setData('text/plain', draggedEmote);
        });
    });

    canvasWrapper.addEventListener('dragover', (e) => {
        e.preventDefault(); // Allow drop
    });

    canvasWrapper.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!draggedEmote) return;

        const wrapperRect = canvasWrapper.getBoundingClientRect();
        
        // Calculate position relative to the wrapper
        const x = e.clientX - wrapperRect.left;
        const y = e.clientY - wrapperRect.top;

        placeEmote(draggedEmote, x, y);
        draggedEmote = null;
    });

    // Support clicking to add emote to center
    emotesList.forEach(emote => {
        emote.addEventListener('click', (e) => {
            const wrapperRect = canvasWrapper.getBoundingClientRect();
            placeEmote(e.target.textContent, wrapperRect.width / 2, wrapperRect.height / 2);
        });
    });

    function placeEmote(emoji, startX, startY) {
        const el = document.createElement('span');
        el.className = 'placed-emote';
        el.textContent = emoji;
        el.style.left = `${startX}px`;
        el.style.top = `${startY}px`;
        
        // Make draggable (Mouse & Touch)
        let isDragging = false;
        let startClientX, startClientY, initialLeft, initialTop;

        const startDrag = (clientX, clientY, e) => {
            isDragging = true;
            startClientX = clientX;
            startClientY = clientY;
            initialLeft = parseInt(el.style.left) || 0;
            initialTop = parseInt(el.style.top) || 0;
            e.stopPropagation(); 
            // e.preventDefault() is sometimes needed to prevent scrolling, but handled in touchmove
        };

        el.addEventListener('mousedown', (e) => startDrag(e.clientX, e.clientY, e));
        el.addEventListener('touchstart', (e) => {
            startDrag(e.touches[0].clientX, e.touches[0].clientY, e);
        }, { passive: false });

        const moveDrag = (clientX, clientY) => {
            if (!isDragging) return;
            const dx = clientX - startClientX;
            const dy = clientY - startClientY;
            el.style.left = `${initialLeft + dx}px`;
            el.style.top = `${initialTop + dy}px`;
        };

        document.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
        document.addEventListener('touchmove', (e) => {
            if (isDragging) {
                moveDrag(e.touches[0].clientX, e.touches[0].clientY);
                e.preventDefault(); // Prevent scrolling while dragging
            }
        }, { passive: false });

        const endDrag = () => {
            isDragging = false;
        };

        document.addEventListener('mouseup', endDrag);
        document.addEventListener('touchend', endDrag);

        // Double click/tap to remove
        let lastTap = 0;
        el.addEventListener('touchend', (e) => {
            const currentTime = new Date().getTime();
            const tapLength = currentTime - lastTap;
            if (tapLength < 500 && tapLength > 0) {
                el.remove();
                e.preventDefault();
            }
            lastTap = currentTime;
        });
        
        el.addEventListener('dblclick', () => {
            el.remove();
        });

        canvasWrapper.appendChild(el);
    }

    retakeBtn.addEventListener('click', async () => {
        if (renderLoopId) {
            cancelAnimationFrame(renderLoopId);
            renderLoopId = null;
        }
        videoElements.forEach(v => { v.pause(); v.src = ''; });
        photos.forEach(url => URL.revokeObjectURL(url));
        photos = [];
        videoElements = [];
        
        downloadLiveBtn.classList.add('hidden');
        document.querySelectorAll('.placed-emote').forEach(el => el.remove());
        
        const hasCamera = await initCamera();
        if (hasCamera) {
            currentShotEl.textContent = '1';
            switchScreen('camera');
        } else {
            switchScreen('setup');
        }
    });

    function drawPlacedEmotesToCanvas() {
        const placedEmotes = document.querySelectorAll('.placed-emote');
        if (placedEmotes.length === 0) return;
        
        const canvasRect = resultCanvas.getBoundingClientRect();
        const scaleX = resultCanvas.width / canvasRect.width;
        const scaleY = resultCanvas.height / canvasRect.height;
        
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        
        placedEmotes.forEach(el => {
            const emoteRect = el.getBoundingClientRect();
            
            // Calculate center position of the emote relative to the canvas DOM element
            const emoteCenterX = emoteRect.left + (emoteRect.width / 2) - canvasRect.left;
            const emoteCenterY = emoteRect.top + (emoteRect.height / 2) - canvasRect.top;
            
            // Scale to actual canvas drawing coordinates
            const drawX = emoteCenterX * scaleX;
            const drawY = emoteCenterY * scaleY;
            
            // Calculate font size relative to canvas scaling
            const scaledFontSize = 32 * scaleX;
            ctx.font = `${scaledFontSize}px sans-serif`;
            
            ctx.fillText(el.textContent, drawX, drawY);
        });
        ctx.restore();
    }

    downloadBtn.addEventListener('click', () => {
        // Stop animation briefly to capture clean frame
        cancelAnimationFrame(renderLoopId);
        
        // Draw one final frame with emotes
        drawPlacedEmotesToCanvas();

        const link = document.createElement('a');
        link.download = `photobooth-${Date.now()}.png`;
        link.href = resultCanvas.toDataURL('image/png');
        link.click();
        
        // Resume animation
        renderLoopId = requestAnimationFrame(renderCanvasLoop);
    });
    
    downloadLiveBtn.addEventListener('click', async () => {
        isExportingLive = true;
        downloadLiveBtn.disabled = true;
        downloadLiveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
        
        // Reset videos to start
        videoElements.forEach(v => v.currentTime = 0);
        
        // Capture stream from canvas at 30fps
        const stream = resultCanvas.captureStream(30);
        
        let options = { mimeType: 'video/webm', videoBitsPerSecond: 3500000 };
        let ext = 'webm';
        
        if (MediaRecorder.isTypeSupported('video/mp4')) {
            options = { mimeType: 'video/mp4', videoBitsPerSecond: 3500000 };
            ext = 'mp4';
        } else if (MediaRecorder.isTypeSupported('video/webm;codecs=h264')) {
            options = { mimeType: 'video/webm;codecs=h264', videoBitsPerSecond: 3500000 };
        }
        
        const recorder = new MediaRecorder(stream, options);
        const chunks = [];
        
        // Request data more frequently to keep chunks small and memory smooth
        recorder.ondataavailable = e => {
            if (e.data.size > 0) chunks.push(e.data);
        };
        
        recorder.onstop = () => {
            const blob = new Blob(chunks, { type: options.mimeType });
            const url = URL.createObjectURL(blob);
            
            const link = document.createElement('a');
            link.download = `photobooth-live-${Date.now()}.${ext}`;
            link.href = url;
            link.click();
            
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            
            isExportingLive = false;
            downloadLiveBtn.disabled = false;
            downloadLiveBtn.innerHTML = '<i class="fas fa-video"></i> Save Live Photo';
        };
        
        // Pass timeslice to start (100ms) to force data flushes, much smoother on Safari
        recorder.start(100);
        
        // Record for 3.5 seconds (slightly longer than 1 loop)
        setTimeout(() => {
            recorder.stop();
        }, 3500);
    });

    // --- UTILS ---

    function switchScreen(screenName) {
        Object.values(screens).forEach(screen => {
            screen.classList.remove('active');
        });
        screens[screenName].classList.add('active');
    }
});
