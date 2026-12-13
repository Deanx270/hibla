import { useEffect, useRef, useState } from "react";
import { RotateCcw, Undo2 } from "lucide-react";
import { Button, ModalDialog } from "./ui";
import { measurePhoto, RULER_CM } from "../services/photoCalibration";

const prompts = [
  "Mark the 0 cm line on the ruler.",
  `Mark the ${RULER_CM} cm line on the ruler.`,
  "Mark the crown of the head.",
  "Mark the longest hair ends.",
];

function drawPhoto(canvas, photo, points, cursor) {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(photo, 0, 0, width, height);
  const style = getComputedStyle(canvas);
  const outline = style.getPropertyValue("--color-on-primary");
  const ink = style.getPropertyValue("--color-primary");
  const toScreen = ({ x, y }) => ({
    x: x * width / photo.naturalWidth,
    y: y * height / photo.naturalHeight,
  });
  const marks = points.map(toScreen);
  for (let i = 1; i < marks.length; i += 2) {
    ctx.beginPath();
    ctx.moveTo(marks[i - 1].x, marks[i - 1].y);
    ctx.lineTo(marks[i].x, marks[i].y);
    ctx.setLineDash(i === 1 ? [7, 4] : []);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.font = "600 12px " + style.fontFamily;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  marks.forEach(({ x, y }, index) => {
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, 2 * Math.PI);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = outline;
    ctx.stroke();
    ctx.fillStyle = outline;
    ctx.fillText(String(index + 1), x, y);
  });
  if (cursor) {
    const { x, y } = toScreen(cursor);
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 2 * Math.PI);
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export default function PhotoRuler({ photo, points, onChange, onClose }) {
  const canvasRef = useRef(null);
  const [error, setError] = useState("");
  const [cursor, setCursor] = useState(null);
  const { lengthCm, pixelsPerCm } = measurePhoto(points);
  const width = photo.naturalWidth;
  const height = photo.naturalHeight;
  const scale = Math.min(1, 1600 / Math.max(width, height));

  useEffect(() => {
    const canvas = canvasRef.current;
    const redraw = () => drawPhoto(canvas, photo, points, lengthCm ? null : cursor);
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas);
    redraw();
    return () => observer.disconnect();
  }, [photo, points, cursor, lengthCm]);

  function update(next) {
    const result = measurePhoto(next);
    setError(result.error || "");
    if (!result.error) onChange(next);
  }

  function place(point) {
    const previous = points[0];
    const displayScale = canvasRef.current.getBoundingClientRect().width / width;
    if (points.length === 1 && Math.hypot(point.x - previous.x, point.y - previous.y) * displayScale < 8) {
      setError("Mark the other end of the ruler.");
      return;
    }
    update([...points, point]);
  }

  function mark(event) {
    if (lengthCm) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) * width / rect.width;
    const y = (event.clientY - rect.top) * height / rect.height;
    setCursor(null);
    place({ x, y });
  }

  function handleKey(event) {
    if (lengthCm) return;
    const { key, shiftKey, currentTarget } = event;
    const pos = cursor || { x: width / 2, y: height / 2 };
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (!event.repeat) place(pos);
    } else if (key.startsWith("Arrow")) {
      event.preventDefault();
      const step = (shiftKey ? 10 : 1) * width / currentTarget.getBoundingClientRect().width;
      const dx = Number(key === "ArrowRight") - Number(key === "ArrowLeft");
      const dy = Number(key === "ArrowDown") - Number(key === "ArrowUp");
      setCursor({
        x: Math.max(0, Math.min(width, pos.x + step * dx)),
        y: Math.max(0, Math.min(height, pos.y + step * dy)),
      });
    }
  }

  return (
    <ModalDialog open title={`Measure with ${RULER_CM} cm ruler`} onClose={onClose}>
      <div className="stack-md photo-ruler">
        <div role="status" id="ruler-instruction">
          <strong>{lengthCm ? `${lengthCm} cm measured` : points.length < 2 ? "Step 1 of 2 · Ruler" : "Step 2 of 2 · Hair"}</strong>
          <p className="text-sm text-secondary mb-0">
            {lengthCm ? "Straight-line length added to your scan." : prompts[points.length]}
          </p>
        </div>
        <canvas
          ref={canvasRef}
          width={Math.max(1, Math.round(width * scale))}
          height={Math.max(1, Math.round(height * scale))}
          tabIndex={0}
          role="button"
          aria-label="Mark the back photo. Use arrow keys to move and Enter to mark."
          aria-describedby="ruler-instruction"
          aria-disabled={!!lengthCm}
          onClick={mark}
          onKeyDown={handleKey}
          onFocus={(event) => {
            if (event.target.matches(":focus-visible")) setCursor({ x: width / 2, y: height / 2 });
          }}
          onBlur={() => setCursor(null)}
        />

        <span className="text-xs text-muted" role={error ? "alert" : undefined}>
          {error || (pixelsPerCm ? `Scale · ${pixelsPerCm.toFixed(1)} px/cm` : "Keep the ruler level with the hair in the photo.")}
        </span>
        <div className="row-wrap">
          <Button size="sm" variant="outline" disabled={!points.length} onClick={() => update(points.slice(0, -1))}>
            <Undo2 aria-hidden="true" size={15} /> Undo
          </Button>
          <Button size="sm" variant="ghost" disabled={!points.length} onClick={() => update([])}>
            <RotateCcw aria-hidden="true" size={15} /> Reset
          </Button>
          <Button size="sm" onClick={onClose}>{lengthCm ? "Done" : "Close"}</Button>
        </div>
      </div>
    </ModalDialog>
  );
}
