// =========================
// DOM HELPERS
// =========================

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];


// =========================
// DOM ELEMENTS
// =========================

const ui = {
  video: $("#webcam"),
  overlay: $("#overlay"),
  stage: $("#slideStage"),

  slideCanvas: $("#slideCanvas"),
  slideImage: $("#slideImage"),

  slides: $$(".slide"),

  deckUpload: $("#deckUpload"),

  startBtn: $("#startCameraBtn"),
  fullscreenBtn: $("#fullscreenBtn"),

  prevBtn: $("#prevBtn"),
  nextBtn: $("#nextBtn"),

  slideCounter: $("#slideCounter"),
  progress: $("#progressFill"),

  status: $("#aiStatus"),
  cameraMessage: $("#cameraMessage"),

  gesture: $("#gestureName"),
  confidence: $("#confidenceText"),
  confidenceBar: $("#confidenceFill"),

  eventLog: $("#eventLog"),

  timer: $("#timerText"),
  pointer: $("#pointerText"),

  laser: $("#laserDot"),

  deckName: $("#deckName"),
  deckType: $("#deckType")
};

const ctx = ui.overlay.getContext("2d");
const slideCtx = ui.slideCanvas.getContext("2d");


// =========================
// APP STATE
// =========================

const state = {
  slide: 0,

  pointer: false,

  timer: false,
  timerId: null,
  seconds: 0,

  camera: null,
  hands: null,

  lastAction: 0,

  deckMode: "built-in",

  pdf: null,
  pdfLib: null,

  imageSlides: [],

  swipeTrail: [],

  gestureFrames: 0,
  currentGesture: "",

  renderToken: 0
};


// =========================
// CONSTANTS
// =========================

const ACTION_DELAY = 1200;
const SWIPE_WINDOW = 10;
const SWIPE_DISTANCE = 0.22;
const STABLE_FRAMES = 6;

const GESTURES = {
  LEFT: "Swipe Left",
  RIGHT: "Swipe Right",
  POINTER: "Pointing",
  PINKY: "Pinky",
  PEACE: "Peace Sign"
};


// =========================
// SLIDES
// =========================

function getSlideCount() {
  if (state.deckMode === "pdf" && state.pdf) {
    return state.pdf.numPages;
  }

  if (state.deckMode === "images") {
    return state.imageSlides.length;
  }

  return ui.slides.length;
}

function updateSlides() {
  const total = getSlideCount();

  if (state.slide < 0) state.slide = 0;
  if (state.slide >= total) state.slide = total - 1;

  ui.stage.classList.toggle(
    "uploaded",
    state.deckMode !== "built-in"
  );

  ui.slideCanvas.classList.toggle(
    "active",
    state.deckMode === "pdf"
  );

  ui.slideImage.classList.toggle(
    "active",
    state.deckMode === "images"
  );

  if (state.deckMode === "built-in") {
    ui.slides.forEach((slide, index) => {
      slide.classList.toggle("active", index === state.slide);
    });
  } else {
    ui.slides.forEach((slide) => {
      slide.classList.remove("active");
    });

    renderUploadedSlide();
  }

  ui.slideCounter.textContent =
    `${state.slide + 1} / ${total}`;

  ui.progress.style.width =
    `${((state.slide + 1) / total) * 100}%`;
}

function nextSlide() {
  if (state.slide >= getSlideCount() - 1) return;

  state.slide++;
  updateSlides();

  log("Next slide");
}

function prevSlide() {
  if (state.slide <= 0) return;

  state.slide--;
  updateSlides();

  log("Previous slide");
}


// =========================
// PDF / IMAGE RENDERING
// =========================

async function renderUploadedSlide() {
  if (state.deckMode === "images") {
    ui.slideImage.src =
      state.imageSlides[state.slide] || "";

    return;
  }

  if (state.deckMode !== "pdf" || !state.pdf) return;

  const token = ++state.renderToken;

  const page =
    await state.pdf.getPage(state.slide + 1);

  if (token !== state.renderToken) return;

  const rect = ui.stage.getBoundingClientRect();

  const dpr = window.devicePixelRatio || 1;

  ui.slideCanvas.width = rect.width * dpr;
  ui.slideCanvas.height = rect.height * dpr;

  slideCtx.fillStyle = "#111";
  slideCtx.fillRect(
    0,
    0,
    ui.slideCanvas.width,
    ui.slideCanvas.height
  );

  const base = page.getViewport({ scale: 1 });

  const scale = Math.min(
    ui.slideCanvas.width / base.width,
    ui.slideCanvas.height / base.height
  );

  const viewport = page.getViewport({ scale });

  const temp = document.createElement("canvas");

  temp.width = viewport.width;
  temp.height = viewport.height;

  const tempCtx = temp.getContext("2d");

  await page.render({
    canvasContext: tempCtx,
    viewport
  }).promise;

  const x =
    (ui.slideCanvas.width - temp.width) / 2;

  const y =
    (ui.slideCanvas.height - temp.height) / 2;

  slideCtx.drawImage(temp, x, y);
}


// =========================
// POINTER
// =========================

function setPointer(active) {
  state.pointer = active;

  ui.pointer.textContent =
    active ? "On" : "Off";

  ui.laser.classList.toggle("on", active);
}

function updatePointer(landmarks, active) {
  setPointer(active);

  if (!active) return;

  const finger = landmarks[8];

  const rect =
    ui.stage.getBoundingClientRect();

  ui.laser.style.left =
    `${(1 - finger.x) * rect.width}px`;

  ui.laser.style.top =
    `${finger.y * rect.height}px`;
}


// =========================
// TIMER
// =========================

function toggleTimer() {
  state.timer = !state.timer;

  clearInterval(state.timerId);

  if (state.timer) {
    state.timerId = setInterval(() => {
      state.seconds++;

      ui.timer.textContent =
        formatTime(state.seconds);
    }, 1000);
  }

  log(
    state.timer
      ? "Timer started"
      : "Timer paused"
  );
}

function formatTime(total) {
  const mins =
    String(Math.floor(total / 60))
      .padStart(2, "0");

  const secs =
    String(total % 60)
      .padStart(2, "0");

  return `${mins}:${secs}`;
}


// =========================
// UI
// =========================

function log(message) {
  const item = document.createElement("p");

  item.textContent =
    `${new Date().toLocaleTimeString()} • ${message}`;

  if (ui.eventLog.textContent.includes("Waiting")) {
    ui.eventLog.innerHTML = "";
  }

  ui.eventLog.prepend(item);

  while (ui.eventLog.children.length > 6) {
    ui.eventLog.lastChild.remove();
  }
}

function setGesture(name, confidence = 0) {
  ui.gesture.textContent = name;

  const percent =
    Math.round(confidence * 100);

  ui.confidence.textContent =
    `${percent}%`;

  ui.confidenceBar.style.width =
    `${percent}%`;
}


// =========================
// ACTIONS
// =========================

function canTrigger() {
  return (
    Date.now() - state.lastAction >
    ACTION_DELAY
  );
}

function runGestureAction(gesture) {
  if (!canTrigger()) return;

  state.lastAction = Date.now();

  const actions = {
    [GESTURES.LEFT]: nextSlide,
    [GESTURES.RIGHT]: prevSlide,
    [GESTURES.PINKY]: toggleTimer
  };

  actions[gesture]?.();
}


// =========================
// GESTURES
// =========================

function getFingerStates(landmarks) {
  const rightHand =
    landmarks[4].x < landmarks[17].x;

  const thumb =
    rightHand
      ? landmarks[4].x < landmarks[3].x
      : landmarks[4].x > landmarks[3].x;

  return {
    thumb,

    index:
      landmarks[8].y < landmarks[6].y,

    middle:
      landmarks[12].y < landmarks[10].y,

    ring:
      landmarks[16].y < landmarks[14].y,

    pinky:
      landmarks[20].y < landmarks[18].y
  };
}

function classifyGesture(landmarks) {
  const fingers =
    getFingerStates(landmarks);

  const isPointing =
    fingers.index &&
    !fingers.middle &&
    !fingers.ring &&
    !fingers.pinky;

  const isPeace =
    fingers.index &&
    fingers.middle &&
    !fingers.ring &&
    !fingers.pinky;

  const isPinky =
    fingers.pinky &&
    !fingers.thumb &&
    !fingers.index &&
    !fingers.middle &&
    !fingers.ring;

  if (isPointing) {
    return {
      name: GESTURES.POINTER,
      confidence: 0.95
    };
  }

  if (isPeace) {
    return {
      name: GESTURES.PEACE,
      confidence: 0.92
    };
  }

  if (isPinky) {
    return {
      name: GESTURES.PINKY,
      confidence: 0.9
    };
  }

  return {
    name: "Tracking",
    confidence: 0.55
  };
}


// =========================
// SWIPE DETECTION
// =========================

function getPalmCenter(landmarks) {
  const points =
    [0, 5, 9, 13, 17]
      .map((i) => landmarks[i]);

  return {
    x:
      points.reduce((s, p) => s + p.x, 0)
      / points.length,

    y:
      points.reduce((s, p) => s + p.y, 0)
      / points.length
  };
}

function detectSwipe(landmarks, gesture) {
  if (gesture !== GESTURES.PEACE) {
    state.swipeTrail = [];
    return null;
  }

  const palm =
    getPalmCenter(landmarks);

  state.swipeTrail.push({
    x: 1 - palm.x,
    time: Date.now()
  });

  if (
    state.swipeTrail.length >
    SWIPE_WINDOW
  ) {
    state.swipeTrail.shift();
  }

  if (
    state.swipeTrail.length <
    SWIPE_WINDOW
  ) {
    return null;
  }

  const first = state.swipeTrail[0];
  const last =
    state.swipeTrail[
      state.swipeTrail.length - 1
    ];

  const delta =
    last.x - first.x;

  const duration =
    last.time - first.time;

  if (duration > 900) return null;

  if (delta < -SWIPE_DISTANCE) {
    state.swipeTrail = [];

    return {
      name: GESTURES.LEFT,
      confidence: 0.96
    };
  }

  if (delta > SWIPE_DISTANCE) {
    state.swipeTrail = [];

    return {
      name: GESTURES.RIGHT,
      confidence: 0.96
    };
  }

  return null;
}


// =========================
// GESTURE STABILITY
// =========================

function handleStableGesture(gesture) {
  if (gesture.name === state.currentGesture) {
    state.gestureFrames++;
  } else {
    state.currentGesture = gesture.name;
    state.gestureFrames = 1;
  }

  if (
    state.gestureFrames >= STABLE_FRAMES
  ) {
    if (gesture.name === GESTURES.PINKY) {
      runGestureAction(gesture.name);
    }
  }
}


// =========================
// CANVAS
// =========================

function resizeCanvas() {
  const rect =
    ui.overlay.getBoundingClientRect();

  const width = Math.floor(rect.width);
  const height = Math.floor(rect.height);

  if (
    ui.overlay.width !== width ||
    ui.overlay.height !== height
  ) {
    ui.overlay.width = width;
    ui.overlay.height = height;
  }
}


// =========================
// MEDIAPIPE
// =========================

function onResults(results) {
  resizeCanvas();

  ctx.clearRect(
    0,
    0,
    ui.overlay.width,
    ui.overlay.height
  );

  ctx.drawImage(
    results.image,
    0,
    0,
    ui.overlay.width,
    ui.overlay.height
  );

  if (
    !results.multiHandLandmarks ||
    !results.multiHandLandmarks.length
  ) {
    setGesture("No Hand", 0);

    setPointer(false);

    state.swipeTrail = [];

    return;
  }

  const landmarks =
    results.multiHandLandmarks[0];

  drawConnectors(
    ctx,
    landmarks,
    HAND_CONNECTIONS,
    {
      color: "#21d1b2",
      lineWidth: 3
    }
  );

  drawLandmarks(ctx, landmarks, {
    color: "#fff",
    radius: 4
  });

  const gesture =
    classifyGesture(landmarks);

  const swipe =
    detectSwipe(
      landmarks,
      gesture.name
    );

  if (swipe) {
    setGesture(
      swipe.name,
      swipe.confidence
    );

    runGestureAction(swipe.name);
  } else {
    setGesture(
      gesture.name,
      gesture.confidence
    );

    handleStableGesture(gesture);
  }

  updatePointer(
    landmarks,
    gesture.name === GESTURES.POINTER
  );
}


// =========================
// CAMERA
// =========================

async function startCamera() {
  if (!window.Hands || !window.Camera) {
    alert("MediaPipe still loading.");
    return;
  }

  if (!state.hands) {
    state.hands = new Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`
    });

    state.hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.72,
      minTrackingConfidence: 0.72
    });

    state.hands.onResults(onResults);
  }

  state.camera = new Camera(ui.video, {
    onFrame: async () => {
      await state.hands.send({
        image: ui.video
      });
    },

    width: 640,
    height: 480
  });

  await state.camera.start();

  ui.startBtn.textContent =
    "Camera Running";

  ui.startBtn.disabled = true;

  ui.status.textContent = "Live";
  ui.status.classList.add("live");

  ui.cameraMessage.classList.add("hidden");

  log("Camera started");
}


// =========================
// FILE UPLOADS
// =========================

async function loadDeck(event) {
  const files =
    [...event.target.files];

  if (!files.length) return;

  const pdf =
    files.find((file) =>
      file.name.endsWith(".pdf")
    );

  const images =
    files.filter((file) =>
      file.type.startsWith("image/")
    );

  if (pdf) {
    loadPdf(pdf);
    return;
  }

  if (images.length) {
    loadImages(images);
  }
}

async function loadPdf(file) {
  state.deckMode = "pdf";

  ui.deckName.textContent =
    file.name;

  ui.deckType.textContent =
    "PDF presentation loaded";

  if (!state.pdfLib) {
    state.pdfLib = await import(
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.mjs"
    );

    state.pdfLib.GlobalWorkerOptions.workerSrc =
      "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.mjs";
  }

  const buffer =
    await file.arrayBuffer();

  state.pdf =
    await state.pdfLib
      .getDocument({ data: buffer })
      .promise;

  state.slide = 0;

  updateSlides();

  log(`Loaded ${file.name}`);
}

async function loadImages(files) {
  state.deckMode = "images";

  state.imageSlides =
    await Promise.all(
      files.map(fileToDataUrl)
    );

  ui.deckName.textContent =
    `${files.length} image slides`;

  ui.deckType.textContent =
    "Image presentation loaded";

  state.slide = 0;

  updateSlides();

  log("Image deck loaded");
}

function fileToDataUrl(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = () =>
      resolve(reader.result);

    reader.readAsDataURL(file);
  });
}


// =========================
// FULLSCREEN
// =========================

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    ui.stage.requestFullscreen();
  } else {
    document.exitFullscreen();
  }
}


// =========================
// EVENTS
// =========================

ui.startBtn.addEventListener(
  "click",
  startCamera
);

ui.prevBtn.addEventListener(
  "click",
  prevSlide
);

ui.nextBtn.addEventListener(
  "click",
  nextSlide
);

ui.fullscreenBtn.addEventListener(
  "click",
  toggleFullscreen
);

ui.deckUpload.addEventListener(
  "change",
  loadDeck
);

document.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "ArrowRight") {
      nextSlide();
    }

    if (event.key === "ArrowLeft") {
      prevSlide();
    }

    if (event.key === "f") {
      toggleFullscreen();
    }

    if (event.key === " ") {
      event.preventDefault();
      toggleTimer();
    }
  }
);

window.addEventListener(
  "resize",
  () => {
    if (state.deckMode === "pdf") {
      renderUploadedSlide();
    }
  }
);


// =========================
// INIT
// =========================

updateSlides();