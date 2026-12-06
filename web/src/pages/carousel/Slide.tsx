import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/800.css";
import { forwardRef, type CSSProperties, type ReactNode } from "react";
import { CRITERIA, criterionScore, totalScore, type MarketItem, type Profile, type Slide, type Weights } from "@shared/carousel";
import { media } from "../../api";

/**
 * Tech Tiện design system: every slide is built from these tokens and layouts, never free-form, so the posts are
 * recognisable without a logo. Sizes are in canvas pixels (1080×1920); the preview scales the whole canvas down.
 */
export const W = 1080;
export const H = 1920;
export const DS = {
  font: "'Be Vietnam Pro', system-ui, sans-serif",
  ink: "#0F1222",
  panel: "#1A1F38",
  line: "rgba(255,255,255,0.10)",
  text: "#FFFFFF",
  muted: "rgba(255,255,255,0.68)",
  accent: "#FFD43B",
  accentInk: "#1A1400",
  good: "#4ADE9B",
  bad: "#FF7A7A",
  card: "#FFFFFF",
  radius: 44,
  pad: 84,
};

export type SlideContext = { items: Map<string, MarketItem>; profiles: Map<string, Profile>; weights: Weights; index: number; total: number };

const nameOf = (ctx: SlideContext, itemId: string) => ctx.profiles.get(itemId)?.score?.shortName || ctx.items.get(itemId)?.name || itemId;
const bandOf = (ctx: SlideContext, itemId: string) => ctx.profiles.get(itemId)?.band ?? ctx.items.get(itemId)?.band ?? null;
const imageOf = (ctx: SlideContext, itemId: string, pick = 0) => {
  const images = ctx.profiles.get(itemId)?.images ?? [];
  const file = images[Math.min(pick, images.length - 1)];
  return file ? media(file) : null;
};
const scoreOf = (ctx: SlideContext, itemId: string) => {
  const p = ctx.profiles.get(itemId);
  return p ? totalScore(p.score, p.overrides, ctx.weights) : null;
};

function Frame({ ctx, children, style }: { ctx: SlideContext; children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      style={{
        width: W,
        height: H,
        position: "relative",
        overflow: "hidden",
        fontFamily: DS.font,
        color: DS.text,
        background: `radial-gradient(120% 70% at 100% 0%, #2A2F6B 0%, ${DS.ink} 55%), ${DS.ink}`,
        boxSizing: "border-box",
        padding: `${DS.pad + 40}px ${DS.pad}px ${DS.pad + 40}px`,
        display: "flex",
        flexDirection: "column",
        ...style,
      }}
    >
      {/* Signature corner shape and counter: the recognisable bits, in place of a logo. */}
      <div style={{ position: "absolute", top: -170, right: -170, width: 380, height: 380, borderRadius: "50%", background: DS.accent, opacity: 0.95 }} />
      <div style={{ position: "absolute", top: 70, left: DS.pad, display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ background: DS.accent, color: DS.accentInk, fontWeight: 800, fontSize: 30, padding: "8px 20px", borderRadius: 999 }}>
          {String(ctx.index + 1).padStart(2, "0")}
          <span style={{ opacity: 0.55 }}>/{String(ctx.total).padStart(2, "0")}</span>
        </span>
      </div>
      <div style={{ position: "absolute", bottom: 64, left: DS.pad, right: DS.pad, display: "flex", gap: 10 }}>
        {Array.from({ length: ctx.total }, (_, i) => (
          <span key={i} style={{ flex: 1, height: 8, borderRadius: 8, background: i <= ctx.index ? DS.accent : DS.line }} />
        ))}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", marginTop: 80, minHeight: 0, overflow: "hidden" }}>{children}</div>
    </div>
  );
}

function Photo({ src, size, style }: { src: string | null; size: number; style?: CSSProperties }) {
  return (
    <div style={{ width: size, height: size, borderRadius: DS.radius, background: DS.card, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", boxShadow: "0 30px 60px rgba(0,0,0,0.35)", flexShrink: 0, ...style }}>
      {src ? <img src={src} alt="" crossOrigin="anonymous" style={{ width: "88%", height: "88%", objectFit: "contain" }} /> : <span style={{ color: "#999", fontSize: 28 }}>Chưa có ảnh</span>}
    </div>
  );
}

const Band = ({ band }: { band: string | null }) =>
  band ? (
    <span style={{ alignSelf: "flex-start", border: `3px solid ${DS.accent}`, color: DS.accent, fontWeight: 600, fontSize: 34, padding: "8px 24px", borderRadius: 999 }}>Tầm {band}</span>
  ) : null;

const Title = ({ children, size = 92 }: { children: ReactNode; size?: number }) => <h1 style={{ fontSize: size, lineHeight: 1.08, fontWeight: 800, margin: 0, letterSpacing: -1.5 }}>{children}</h1>;

function Bullets({ lines, color, mark }: { lines: string[]; color: string; mark: string }) {
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 26 }}>
      {lines.map((line, i) => (
        <li key={i} style={{ display: "flex", gap: 22, fontSize: 44, lineHeight: 1.3, fontWeight: 600 }}>
          <span style={{ flexShrink: 0, width: 56, height: 56, borderRadius: 16, background: color, color: DS.ink, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 36 }}>{mark}</span>
          <span>{line}</span>
        </li>
      ))}
    </ul>
  );
}

function ScoreRing({ value, size = 300 }: { value: number | null; size?: number }) {
  const pct = value === null ? 0 : value / 10;
  return (
    <div style={{ width: size, height: size, borderRadius: "50%", background: `conic-gradient(${DS.accent} ${pct * 360}deg, ${DS.line} 0deg)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <div style={{ width: size - 44, height: size - 44, borderRadius: "50%", background: DS.ink, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: size * 0.36, fontWeight: 800, lineHeight: 1, color: DS.accent }}>{value === null ? "–" : value.toFixed(1)}</span>
        <span style={{ fontSize: size * 0.11, color: DS.muted, fontWeight: 600 }}>/10</span>
      </div>
    </div>
  );
}

function Body({ slide, ctx }: { slide: Slide; ctx: SlideContext }) {
  switch (slide.kind) {
    case "cover": {
      const ids = slide.itemIds.slice(0, 3);
      return (
        <>
          <div style={{ marginTop: 60 }}>
            <Title size={slide.title.length > 40 ? 96 : 118}>{slide.title}</Title>
            {slide.subtitle && <p style={{ fontSize: 50, lineHeight: 1.3, color: DS.muted, marginTop: 40, fontWeight: 600 }}>{slide.subtitle}</p>}
          </div>
          <div style={{ marginTop: "auto", marginBottom: 60, display: "flex", justifyContent: "center", alignItems: "flex-end", height: 640 }}>
            {ids.map((id, i) => (
              <Photo
                key={id}
                src={imageOf(ctx, id, i === 0 ? slide.image : 0)}
                size={ids.length === 1 ? 620 : 440}
                style={{ transform: ids.length > 1 ? `rotate(${(i - (ids.length - 1) / 2) * 7}deg) translateY(${i === 1 ? -50 : 0}px)` : undefined, marginLeft: i ? -90 : 0, zIndex: i === 1 ? 2 : 1 }}
              />
            ))}
          </div>
          <p style={{ fontSize: 36, color: DS.accent, fontWeight: 600, margin: "0 0 50px", textAlign: "right" }}>Vuốt xem →</p>
        </>
      );
    }
    case "product":
      return (
        <>
          <Photo src={imageOf(ctx, slide.itemId, slide.image)} size={W - DS.pad * 2} style={{ height: slide.features.length > 3 ? 600 : 700 }} />
          <div style={{ marginTop: 48, display: "flex", flexDirection: "column", gap: 24 }}>
            <Band band={bandOf(ctx, slide.itemId)} />
            <Title size={72}>{slide.name || nameOf(ctx, slide.itemId)}</Title>
            {slide.headline && <p style={{ fontSize: 42, color: DS.muted, margin: 0, lineHeight: 1.3 }}>{slide.headline}</p>}
          </div>
          <div style={{ marginTop: 40 }}>
            <Bullets lines={slide.features} color={DS.accent} mark="✓" />
          </div>
        </>
      );
    case "proscons":
      return (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
            <Photo src={imageOf(ctx, slide.itemId, slide.image)} size={220} style={{ borderRadius: 32 }} />
            <Title size={64}>{nameOf(ctx, slide.itemId)}</Title>
          </div>
          <div style={{ marginTop: 70, background: DS.panel, borderRadius: DS.radius, padding: 56, border: `2px solid ${DS.line}` }}>
            <p style={{ fontSize: 40, fontWeight: 800, color: DS.good, margin: "0 0 34px" }}>Điểm cộng</p>
            <Bullets lines={slide.pros} color={DS.good} mark="+" />
          </div>
          {slide.cons.length > 0 && (
            <div style={{ marginTop: 36, background: DS.panel, borderRadius: DS.radius, padding: 56, border: `2px solid ${DS.line}` }}>
              <p style={{ fontSize: 40, fontWeight: 800, color: DS.bad, margin: "0 0 34px" }}>Điểm trừ</p>
              <Bullets lines={slide.cons} color={DS.bad} mark="–" />
            </div>
          )}
        </>
      );
    case "score": {
      const profile = ctx.profiles.get(slide.itemId);
      return (
        <>
          <p style={{ fontSize: 40, fontWeight: 800, color: DS.accent, margin: 0, letterSpacing: 2 }}>ĐIỂM TECH TIỆN</p>
          <Title size={64}>{nameOf(ctx, slide.itemId)}</Title>
          <div style={{ display: "flex", alignItems: "center", gap: 56, marginTop: 64 }}>
            <ScoreRing value={scoreOf(ctx, slide.itemId)} size={340} />
            <Photo src={imageOf(ctx, slide.itemId, slide.image)} size={340} />
          </div>
          <div style={{ marginTop: 70, display: "flex", flexDirection: "column", gap: 34 }}>
            {CRITERIA.map((c) => {
              const v = profile ? criterionScore(profile, c.key) : null;
              return (
                <div key={c.key}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 38, fontWeight: 600, marginBottom: 12 }}>
                    <span>{c.label}</span>
                    <span style={{ color: DS.accent, fontWeight: 800 }}>{v === null ? "–" : v.toFixed(1)}</span>
                  </div>
                  <div style={{ height: 22, borderRadius: 22, background: DS.line }}>
                    <div style={{ height: 22, borderRadius: 22, width: `${(v ?? 0) * 10}%`, background: DS.accent }} />
                  </div>
                </div>
              );
            })}
          </div>
          {slide.verdict && <p style={{ marginTop: "auto", marginBottom: 40, fontSize: 44, lineHeight: 1.35, fontWeight: 600, borderLeft: `10px solid ${DS.accent}`, paddingLeft: 36 }}>{slide.verdict}</p>}
        </>
      );
    }
    case "summary":
      return (
        <>
          <Title size={84}>{slide.title}</Title>
          <div style={{ marginTop: 64, display: "flex", flexDirection: "column", gap: 30 }}>
            {slide.rows.map((row) => (
              <div key={row.itemId} style={{ display: "flex", alignItems: "center", gap: 32, background: DS.panel, borderRadius: DS.radius, padding: 28, border: `2px solid ${DS.line}` }}>
                <Photo src={imageOf(ctx, row.itemId)} size={170} style={{ borderRadius: 28, boxShadow: "none" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 40, fontWeight: 800, margin: 0, lineHeight: 1.15 }}>{nameOf(ctx, row.itemId)}</p>
                  <p style={{ fontSize: 34, color: DS.muted, margin: "10px 0 0", fontWeight: 600 }}>{row.label}</p>
                </div>
                <span style={{ background: DS.accent, color: DS.accentInk, fontWeight: 800, fontSize: 48, borderRadius: 28, padding: "14px 24px" }}>{scoreOf(ctx, row.itemId)?.toFixed(1) ?? "–"}</span>
              </div>
            ))}
          </div>
        </>
      );
    case "tip":
      return (
        <>
          <p style={{ fontSize: 40, fontWeight: 800, color: DS.accent, margin: "0 0 24px", letterSpacing: 2 }}>MẸO NHỎ</p>
          <Title size={88}>{slide.title}</Title>
          {slide.body && <p style={{ fontSize: 46, lineHeight: 1.4, color: DS.muted, marginTop: 48 }}>{slide.body}</p>}
          <div style={{ marginTop: 56 }}>
            <Bullets lines={slide.bullets} color={DS.accent} mark="•" />
          </div>
        </>
      );
    case "cta":
      return (
        <div style={{ margin: "auto 0", display: "flex", flexDirection: "column", gap: 56 }}>
          <Title size={112}>{slide.title}</Title>
          {slide.body && <p style={{ fontSize: 50, lineHeight: 1.35, color: DS.muted, margin: 0, fontWeight: 600 }}>{slide.body}</p>}
          <div style={{ display: "flex", gap: 24 }}>
            {["Follow", "Lưu bài", "Chia sẻ"].map((t, i) => (
              <span key={t} style={{ background: i === 0 ? DS.accent : "transparent", color: i === 0 ? DS.accentInk : DS.text, border: `3px solid ${i === 0 ? DS.accent : DS.line}`, fontSize: 40, fontWeight: 800, padding: "22px 40px", borderRadius: 999 }}>
                {t}
              </span>
            ))}
          </div>
        </div>
      );
  }
}

/** The full-size canvas. Export snapshots this node as it is; the preview wraps it in a scaled box. */
export const SlideCanvas = forwardRef<HTMLDivElement, { slide: Slide; ctx: SlideContext }>(function SlideCanvas({ slide, ctx }, ref) {
  return (
    <div ref={ref} style={{ width: W, height: H }}>
      <Frame ctx={ctx}>
        <Body slide={slide} ctx={ctx} />
      </Frame>
    </div>
  );
});

export function SlidePreview({ slide, ctx, width }: { slide: Slide; ctx: SlideContext; width: number }) {
  const scale = width / W;
  return (
    <div style={{ width, height: H * scale, overflow: "hidden", borderRadius: 12, flexShrink: 0 }} className="shadow-card">
      <div style={{ transform: `scale(${scale})`, transformOrigin: "top left" }}>
        <SlideCanvas slide={slide} ctx={ctx} />
      </div>
    </div>
  );
}
