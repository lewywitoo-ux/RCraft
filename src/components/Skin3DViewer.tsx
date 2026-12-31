import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";

interface Skin3DViewerProps {
  skinDataUrl: string;
  slim: boolean;
}

interface CubeFaceProps {
  skinUrl: string;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  width: number;
  height: number;
  transform: string;
  scale?: number;
}

function CubeFace({ skinUrl, sx, sy, sw, sh, width, height, transform, scale = 1 }: CubeFaceProps) {
  // Texture is 64x64. Scale background so 1 texture px maps to `pxScale` CSS px.
  const pxW = (width / sw) * scale;
  const pxH = (height / sh) * scale;
  return (
    <div
      className="mc3d-face"
      style={{
        width: `${width}px`,
        height: `${height}px`,
        transform,
        backgroundImage: skinUrl ? `url(${skinUrl})` : undefined,
        backgroundSize: `${64 * pxW}px ${64 * pxH}px`,
        backgroundPosition: `${-sx * pxW}px ${-sy * pxH}px`,
      }}
    />
  );
}

interface BoxProps {
  skinUrl: string;
  w: number;
  h: number;
  d: number;
  u: number;
  v: number;
  texW: number;
  texH: number;
  texD: number;
  transform: string;
  className?: string;
}

function McBox({ skinUrl, w, h, d, u, v, texW, texH, texD, transform, className }: BoxProps) {
  // Standard Minecraft UV box layout:
  // Top:    (u + texD,         v,        texW, texD)
  // Bottom: (u + texD + texW,  v,        texW, texD)
  // Right:  (u,                v + texD, texD, texH)
  // Front:  (u + texD,         v + texD, texW, texH)
  // Left:   (u + texD + texW,  v + texD, texD, texH)
  // Back:   (u + texD*2 + texW,v + texD, texW, texH)
  return (
    <div
      className={`mc3d-part ${className ?? ""}`}
      style={{
        width: `${w}px`,
        height: `${h}px`,
        marginLeft: `${-w / 2}px`,
        marginTop: `${-h / 2}px`,
        transform,
      }}
    >
      <CubeFace
        skinUrl={skinUrl}
        sx={u + texD}
        sy={v + texD}
        sw={texW}
        sh={texH}
        width={w}
        height={h}
        transform={`translateZ(${d / 2}px)`}
      />
      <CubeFace
        skinUrl={skinUrl}
        sx={u + texD * 2 + texW}
        sy={v + texD}
        sw={texW}
        sh={texH}
        width={w}
        height={h}
        transform={`rotateY(180deg) translateZ(${d / 2}px)`}
      />
      <CubeFace
        skinUrl={skinUrl}
        sx={u}
        sy={v + texD}
        sw={texD}
        sh={texH}
        width={d}
        height={h}
        transform={`rotateY(-90deg) translateZ(${w / 2}px)`}
      />
      <CubeFace
        skinUrl={skinUrl}
        sx={u + texD + texW}
        sy={v + texD}
        sw={texD}
        sh={texH}
        width={d}
        height={h}
        transform={`rotateY(90deg) translateZ(${w / 2}px)`}
      />
      <CubeFace
        skinUrl={skinUrl}
        sx={u + texD}
        sy={v}
        sw={texW}
        sh={texD}
        width={w}
        height={d}
        transform={`rotateX(90deg) translateZ(${h / 2}px)`}
      />
      <CubeFace
        skinUrl={skinUrl}
        sx={u + texD + texW}
        sy={v}
        sw={texW}
        sh={texD}
        width={w}
        height={d}
        transform={`rotateX(-90deg) translateZ(${h / 2}px)`}
      />
    </div>
  );
}

export function Skin3DViewer({ skinDataUrl, slim }: Skin3DViewerProps) {
  const [rotX, setRotX] = useState(-10);
  const [rotY, setRotY] = useState(28);
  const [autoSpin, setAutoSpin] = useState(true);
  const [walking, setWalking] = useState(true);
  const draggingRef = useRef<{ x: number; y: number; rx: number; ry: number } | null>(null);

  useEffect(() => {
    if (!autoSpin) return;
    let frameId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (!draggingRef.current) {
        setRotY((prev) => (prev + dt * 32) % 360);
      }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [autoSpin]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = draggingRef.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      setRotY(d.ry + dx * 0.65);
      setRotX(Math.max(-65, Math.min(65, d.rx - dy * 0.55)));
    };
    const onUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const px = 7; // CSS px per Minecraft pixel
  const armTexW = slim ? 3 : 4;
  const armW = armTexW * px;
  const armOffsetX = (4 + armTexW / 2) * px;

  const sceneTransform = useMemo(
    () => `rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg)`,
    [rotX, rotY]
  );

  return (
    <div className="mc3d-wrap">
      <div
        className="mc3d-stage"
        onPointerDown={(e) => {
          setAutoSpin(false);
          draggingRef.current = { x: e.clientX, y: e.clientY, rx: rotX, ry: rotY };
        }}
        title="Przeciągnij myszką, aby obracać model 3D"
      >
        <div className={`mc3d-rig ${walking ? "walking" : ""}`} style={{ transform: sceneTransform }}>
          {/* Head */}
          <McBox
            skinUrl={skinDataUrl}
            w={8 * px}
            h={8 * px}
            d={8 * px}
            u={0}
            v={0}
            texW={8}
            texH={8}
            texD={8}
            transform={`translate3d(0, ${-10 * px}px, 0)`}
          />
          {/* Hat / outer layer */}
          <McBox
            skinUrl={skinDataUrl}
            w={8 * px * 1.12}
            h={8 * px * 1.12}
            d={8 * px * 1.12}
            u={32}
            v={0}
            texW={8}
            texH={8}
            texD={8}
            transform={`translate3d(0, ${-10 * px}px, 0)`}
          />
          {/* Body */}
          <McBox
            skinUrl={skinDataUrl}
            w={8 * px}
            h={12 * px}
            d={4 * px}
            u={16}
            v={16}
            texW={8}
            texH={12}
            texD={4}
            transform="translate3d(0, 0, 0)"
          />
          {/* Right Arm */}
          <McBox
            skinUrl={skinDataUrl}
            w={armW}
            h={12 * px}
            d={4 * px}
            u={40}
            v={16}
            texW={armTexW}
            texH={12}
            texD={4}
            className="mc3d-arm-r"
            transform={`translate3d(${-armOffsetX}px, 0, 0)`}
          />
          {/* Left Arm */}
          <McBox
            skinUrl={skinDataUrl}
            w={armW}
            h={12 * px}
            d={4 * px}
            u={32}
            v={48}
            texW={armTexW}
            texH={12}
            texD={4}
            className="mc3d-arm-l"
            transform={`translate3d(${armOffsetX}px, 0, 0)`}
          />
          {/* Right Leg */}
          <McBox
            skinUrl={skinDataUrl}
            w={4 * px}
            h={12 * px}
            d={4 * px}
            u={0}
            v={16}
            texW={4}
            texH={12}
            texD={4}
            className="mc3d-leg-r"
            transform={`translate3d(${-2 * px}px, ${12 * px}px, 0)`}
          />
          {/* Left Leg */}
          <McBox
            skinUrl={skinDataUrl}
            w={4 * px}
            h={12 * px}
            d={4 * px}
            u={16}
            v={48}
            texW={4}
            texH={12}
            texD={4}
            className="mc3d-leg-l"
            transform={`translate3d(${2 * px}px, ${12 * px}px, 0)`}
          />
        </div>
      </div>

      <div className="mc3d-controls">
        <button className="btn btn-sm" onClick={() => setAutoSpin((s) => !s)}>
          {autoSpin ? <Pause size={13} /> : <Play size={13} />}
          <span>{autoSpin ? "Zatrzymaj" : "Obrót"}</span>
        </button>
        <button className={`btn btn-sm ${walking ? "btn-primary" : ""}`} onClick={() => setWalking((w) => !w)}>
          Chód
        </button>
        <button className="btn btn-sm" onClick={() => { setAutoSpin(false); setRotX(-8); setRotY(0); }}>
          Przód
        </button>
        <button className="btn btn-sm" onClick={() => { setAutoSpin(false); setRotX(-8); setRotY(180); }}>
          Tył
        </button>
        <button className="btn btn-sm" onClick={() => { setAutoSpin(false); setRotX(-8); setRotY(90); }}>
          Bok
        </button>
        <button className="btn btn-sm" onClick={() => { setRotX(-10); setRotY(28); setAutoSpin(true); }} title="Resetuj kamerę">
          <RotateCcw size={13} />
        </button>
      </div>
    </div>
  );
}
