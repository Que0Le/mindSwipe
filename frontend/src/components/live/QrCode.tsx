import { useMemo } from "react";
import qrcode from "qrcode-generator";

/** Free squares around the code: scanners need them. */
const QUIET = 4;

/** A QR code, dark on white in every theme: many phones can't read it inverted. */
export default function QrCode({ text, label }: { text: string; label: string }) {
  const { size, d } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    }
    return { size: n + 2 * QUIET, d };
  }, [text]);
  return (
    <svg className="jn-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
