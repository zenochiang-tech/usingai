const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z || 0) - (b.z || 0);
  return Math.hypot(dx, dy, dz);
}

function classifyLandmarks(lm) {
  const wrist = lm[0];
  const middleMcp = lm[9];
  const handScale = Math.max(dist(wrist, middleMcp), 0.05);

  const isExtended = (tipIdx, pipIdx) =>
    dist(lm[tipIdx], wrist) > dist(lm[pipIdx], wrist) * 1.12;

  const indexOpen = isExtended(8, 6);
  const middleOpen = isExtended(12, 10);
  const ringOpen = isExtended(16, 14);
  const pinkyOpen = isExtended(20, 18);
  const thumbOpen = dist(lm[4], lm[17]) > dist(lm[3], lm[17]) * 1.08;

  const pinchDist = dist(lm[4], lm[8]) / handScale;
  if (pinchDist < 0.30) {
    return 'PINCH';
  }

  const extendedCount = [thumbOpen, indexOpen, middleOpen, ringOpen, pinkyOpen].filter(Boolean).length;

  if (indexOpen && middleOpen && !ringOpen && !pinkyOpen) {
    return 'VICTORY';
  }
  if (extendedCount >= 4) {
    return 'OPEN';
  }
  if (extendedCount <= 1 && !indexOpen && !middleOpen) {
    return 'FIST';
  }
  return 'NEUTRAL';
}

export class GestureController {
  constructor({ videoEl, canvasEl, onGesture, onStatus, onCameraReady }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.onGesture = onGesture;
    this.onStatus = onStatus;
    this.onCameraReady = onCameraReady;

    this.hands = null;
    this.stream = null;
    this.running = false;
    this.rafId = null;
    this.busy = false;
    this.history = [];
  }

  async start() {
    if (this.running) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头访问，请使用 localhost 或 Chrome/Edge 浏览器');
    }

    this.onStatus('正在请求摄像头权限...');
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    });
    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();

    this.canvasEl.width = this.videoEl.videoWidth || 640;
    this.canvasEl.height = this.videoEl.videoHeight || 480;
    if (this.onCameraReady) this.onCameraReady();

    if (!this.hands) {
      this.onStatus('正在初始化本地 AI 手势模型...');
      const HandsCtor = window.Hands;
      if (!HandsCtor) {
        throw new Error('本地 MediaPipe Hands 脚本未加载成功');
      }
      const hands = new HandsCtor({
        locateFile: (file) => new URL(`../vendor/mediapipe-hands/${file}`, import.meta.url).href,
      });
      hands.setOptions({
        maxNumHands: 1,
        modelComplexity: 1,
        minDetectionConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
      hands.onResults(this.handleResults);
      try {
        await hands.initialize();
        this.hands = hands;
      } catch (initErr) {
        console.warn('MediaPipe modelComplexity=1 init failed, retrying lite model:', initErr);
        try {
          hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 0,
            minDetectionConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
          await hands.initialize();
          this.hands = hands;
        } catch (liteErr) {
          console.error('MediaPipe Hands initialize failed:', liteErr);
          const detail = liteErr?.message || String(liteErr || '未知错误');
          throw new Error(`手势模型初始化失败 (${detail})`);
        }
      }
    }

    this.running = true;
    this.onStatus('手势识别已开启 · 请面向摄像头展示手势');
    this.loop();
  }

  stop() {
    this.running = false;
    this.busy = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this.history = [];
  }

  handleResults = (results) => {
    if (!this.running) return;
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      const lm = results.multiHandLandmarks[0];
      this.drawLandmarks(lm);

      const rawGesture = classifyLandmarks(lm);
      this.history.push(rawGesture);
      if (this.history.length > 5) this.history.shift();

      const stableGesture = this.getMajorityGesture();
      // Flip X because webcam is mirrored
      const handX = 1 - lm[9].x;
      const handY = lm[9].y;

      this.onGesture({
        detected: true,
        gesture: stableGesture,
        handX,
        handY,
      });
    } else {
      this.history = [];
      this.onGesture({ detected: false, gesture: 'NONE', handX: 0.5, handY: 0.5 });
    }
  };

  loop = async () => {
    if (!this.running) return;
    if (this.videoEl.readyState >= 2 && !this.busy) {
      this.busy = true;
      try {
        await this.hands.send({ image: this.videoEl });
      } catch (e) {
        console.warn('Hand tracking frame error:', e);
      } finally {
        this.busy = false;
      }
    }
    if (this.running) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  getMajorityGesture() {
    const counts = {};
    let best = 'NEUTRAL';
    let max = 0;
    for (const g of this.history) {
      counts[g] = (counts[g] || 0) + 1;
      if (counts[g] > max) {
        max = counts[g];
        best = g;
      }
    }
    return best;
  }

  drawLandmarks(lm) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    const ctx = this.ctx;

    ctx.strokeStyle = 'rgba(247, 208, 112, 0.85)';
    ctx.lineWidth = 2.5;
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.beginPath();
      ctx.moveTo(lm[a].x * w, lm[a].y * h);
      ctx.lineTo(lm[b].x * w, lm[b].y * h);
      ctx.stroke();
    }

    for (let i = 0; i < lm.length; i++) {
      const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.fillStyle = isTip ? '#34d399' : '#fef08a';
      ctx.beginPath();
      ctx.arc(lm[i].x * w, lm[i].y * h, isTip ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
