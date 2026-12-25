"use client";

import { useEffect, useRef, useState } from "react";
import "./cover-cropper.css";

/** Shape of the saved cover. */
const RATIO = 3 / 2;
const MAX_WIDTH = 2400;

interface Box { x: number; y: number; w: number } // in image pixels; height is w / RATIO
type Corner = "nw" | "ne" | "sw" | "se";

interface Props {
  file: File;
  onCancel: () => void;
  onDone: (cropped: File) => void;
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** Pick the landscape part of a portrait photo to use as the cover: drag the box, resize from its corners. */
export default function CoverCropper({ file, onCancel, onDone }: Props) {
  const [url, setUrl] = useState("");
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState<Box>({ x: 0, y: 0, w: 0 });
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; box: Box; corner: Corner | null } | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  useEffect(() => {
    if (size) boxRef.current?.focus({ preventScroll: true });
  }, [size]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const maxW = size ? Math.min(size.w, size.h * RATIO) : 0;
  const minW = maxW * 0.3;

  /** Keep the box inside the photo. */
  const fit = (b: Box): Box => {
    const w = clamp(b.w, minW, maxW);
    return { w, x: clamp(b.x, 0, size!.w - w), y: clamp(b.y, 0, size!.h - w / RATIO) };
  };

  const onLoad = () => {
    const { naturalWidth: w, naturalHeight: h } = imgRef.current!;
    const bw = Math.min(w, h * RATIO);
    setSize({ w, h });
    setBox({ w: bw, x: (w - bw) / 2, y: (h - bw / RATIO) / 2 });
  };

  const start = (e: React.PointerEvent, corner: Corner | null) => {
    e.preventDefault();
    e.stopPropagation();
    boxRef.current?.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, box, corner };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !size) return;
    const scale = size.w / imgRef.current!.getBoundingClientRect().width;
    const dx = (e.clientX - d.px) * scale;
    const dy = (e.clientY - d.py) * scale;
    if (!d.corner) return setBox(fit({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }));

    // Resizing: the opposite corner stays where it is.
    const west = d.corner.includes("w");
    const north = d.corner.includes("n");
    const ax = west ? d.box.x + d.box.w : d.box.x;
    const ay = north ? d.box.y + d.box.w / RATIO : d.box.y;
    const gx = west ? -dx : dx;
    const gy = (north ? -dy : dy) * RATIO;
    const room = Math.min(west ? ax : size.w - ax, (north ? ay : size.h - ay) * RATIO);
    const w = clamp(d.box.w + (Math.abs(gx) > Math.abs(gy) ? gx : gy), Math.min(minW, room), room);
    setBox({ w, x: west ? ax - w : ax, y: north ? ay - w / RATIO : ay });
  };

  const end = () => { drag.current = null; };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!size) return;
    const step = size.w / 50;
    const by: Record<string, Partial<Box>> = {
      ArrowLeft: { x: box.x - step },
      ArrowRight: { x: box.x + step },
      ArrowUp: { y: box.y - step },
      ArrowDown: { y: box.y + step },
      "+": { w: box.w + step },
      "=": { w: box.w + step },
      "-": { w: box.w - step },
    };
    if (!by[e.key]) return;
    e.preventDefault();
    setBox(fit({ ...box, ...by[e.key] }));
  };

  const crop = () => {
    setBusy(true);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(Math.min(box.w, MAX_WIDTH));
    canvas.height = Math.round(canvas.width / RATIO);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(imgRef.current!, box.x, box.y, box.w, box.w / RATIO, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return setBusy(false);
        onDone(new File([blob], file.name.replace(/\.[^.]*$/, "") + "-cover.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  };

  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  return (
    <div className="crp-overlay" role="dialog" aria-modal="true" aria-label="Crop cover photo">
      <div className="crp-panel">
        <h2>Crop your cover</h2>
        <p>Drag the box to choose the area, and pull a corner to resize it. Keep faces inside the dashed lines so they show on every screen.</p>
        <div className="crp-stage-wrap">
          <div className="crp-stage">
            {url && <img ref={imgRef} src={url} alt="Photo to crop" onLoad={onLoad} draggable={false} />}
            {size && (
              <div
                ref={boxRef}
                className="crp-box"
                tabIndex={0}
                aria-label="Crop area. Arrow keys move it, plus and minus resize it."
                style={{ left: pct(box.x, size.w), top: pct(box.y, size.h), width: pct(box.w, size.w), height: pct(box.w / RATIO, size.h) }}
                onPointerDown={(e) => start(e, null)}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                onKeyDown={onKeyDown}
              >
                <span className="crp-safe" />
                {(["nw", "ne", "sw", "se"] as Corner[]).map((c) => (
                  <span key={c} className={`crp-handle is-${c}`} onPointerDown={(e) => start(e, c)} />
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="crp-actions">
          <button type="button" onClick={onCancel}>Cancel</button>
          <button type="button" className="is-primary" onClick={crop} disabled={!size || busy}>Use this crop</button>
        </div>
      </div>
    </div>
  );
}
