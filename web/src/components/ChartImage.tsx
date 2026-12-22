import { figureImages, type Frame } from "@/lib/figure-image";
import type { Figure } from "@/lib/types";

type Props = { id: string; figure: Figure; frame: Frame; version: string; label: string; first?: boolean; className?: string };

/** A figure as a small picture: it shows without any script, and costs a phone almost nothing. */
export default function ChartImage({ id, figure, frame, version, label, first, className = "" }: Props) {
  const [phone, tablet, wide] = figureImages(id, figure, frame, version);
  return (
    <picture>
      <source media="(max-width: 479px)" srcSet={phone.src} width={phone.width} height={phone.height} />
      <source media="(max-width: 767px)" srcSet={tablet.src} width={tablet.width} height={tablet.height} />
      <img src={wide.src} width={wide.width} height={wide.height} alt={`Figure: ${label}`}
        loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} decoding="async" className={`block h-auto w-full ${className}`} />
    </picture>
  );
}
