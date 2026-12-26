import React, { useMemo, useRef, useState } from "react";
import { RotateCw } from "lucide-react";

function statusPalette(status) {
  if (/FROZEN|DISPUTED|HIGH_RISK/.test(status || "")) {
    return {
      accent: "#b42318",
      rim: "#d96b62",
      plotTop: "#f7ecea",
      plotSideA: "#d8b4af",
      plotSideB: "#b88e88",
      road: "#e4dcd7",
      lawn: "#ead9d6",
      bldgTop: "#fcf6f5",
      bldgLeft: "#ead7d4",
      bldgRight: "#cfafa9",
      glass: "#7e5d5a",
      tree: "#8c6966",
    };
  }
  if (/REVIEW|PENDING|GAP|OVERLAP|RECOVERY|ENCUMBRANCE/.test(status || "")) {
    return {
      accent: "#9a6b2f",
      rim: "#c9964f",
      plotTop: "#f5f1e6",
      plotSideA: "#d5c6a9",
      plotSideB: "#b5a17d",
      road: "#e5e0d4",
      lawn: "#e4e3cf",
      bldgTop: "#fdfbf6",
      bldgLeft: "#ece2cd",
      bldgRight: "#d2c2a3",
      glass: "#5f6860",
      tree: "#6e8268",
    };
  }
  return {
    accent: "#1b3b2f",
    rim: "#8f6b32",
    plotTop: "#eff2ec",
    plotSideA: "#c7cfc3",
    plotSideB: "#a2ae9e",
    road: "#e2dfd6",
    lawn: "#d8e3d2",
    bldgTop: "#ffffff",
    bldgLeft: "#ece8dd",
    bldgRight: "#d2cbb9",
    glass: "#3d554c",
    tree: "#54765e",
  };
}

function normalizeBoundary(boundary) {
  const fallback = [
    [-0.84, -0.68],
    [0.84, -0.68],
    [0.84, 0.68],
    [-0.84, 0.68],
  ];
  if (!Array.isArray(boundary) || boundary.length < 3) return fallback;
  const pts = boundary.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 3) return fallback;

  const lngs = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  const cx = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const cy = (Math.min(...lats) + Math.max(...lats)) / 2;
  const span = Math.max(Math.max(...lngs) - Math.min(...lngs), Math.max(...lats) - Math.min(...lats), 1e-6);
  const norm = pts.map(([x, y]) => [((x - cx) / span) * 1.66, ((y - cy) / span) * 1.66]);

  if (
    norm.length > 3 &&
    Math.abs(norm[0][0] - norm.at(-1)[0]) < 1e-4 &&
    Math.abs(norm[0][1] - norm.at(-1)[1]) < 1e-4
  ) {
    norm.pop();
  }
  return norm;
}

function projectPoint(x, y, z, yawDeg, cx, cy, scale) {
  const rad = (yawDeg * Math.PI) / 180;
  const rx = x * Math.cos(rad) - y * Math.sin(rad);
  const ry = x * Math.sin(rad) + y * Math.cos(rad);
  return [
    Number((cx + (rx - ry) * 0.88 * scale).toFixed(2)),
    Number((cy + (rx + ry) * 0.43 * scale - z * scale).toFixed(2)),
  ];
}

const ptsStr = (pts) => pts.map((p) => `${p[0]},${p[1]}`).join(" ");

function buildPrism(x0, y0, x1, y1, z0, z1, yawDeg, cx, cy, scale, floors = 0) {
  const corners = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  const top = corners.map(([x, y]) => projectPoint(x, y, z1, yawDeg, cx, cy, scale));
  const bot = corners.map(([x, y]) => projectPoint(x, y, z0, yawDeg, cx, cy, scale));

  // Recessed rooftop parapet inset
  const padX = Math.min(0.05, (x1 - x0) * 0.14);
  const padY = Math.min(0.05, (y1 - y0) * 0.14);
  const roofInset = [
    [x0 + padX, y0 + padY],
    [x1 - padX, y0 + padY],
    [x1 - padX, y1 - padY],
    [x0 + padX, y1 - padY],
  ].map(([x, y]) => projectPoint(x, y, z1 - 0.015, yawDeg, cx, cy, scale));

  const rad = (yawDeg * Math.PI) / 180;
  const faces = [];

  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    const [ax, ay] = corners[i];
    const [bx, by] = corners[next];
    const nx = by - ay;
    const ny = -(bx - ax);
    const rnx = nx * Math.cos(rad) - ny * Math.sin(rad);
    const rny = nx * Math.sin(rad) + ny * Math.cos(rad);
    const midX = (ax + bx) / 2;
    const midY = (ay + by) / 2;
    const depth = (midX * Math.cos(rad) - midY * Math.sin(rad)) + (midX * Math.sin(rad) + midY * Math.cos(rad));

    if (rnx + rny > 0) {
      const windows = [];
      if (floors > 0) {
        const floorH = (z1 - z0) / (floors + 0.5);
        for (let f = 0; f < floors; f++) {
          const wz0 = z0 + 0.05 + f * floorH;
          const wz1 = wz0 + floorH * 0.56;
          if (wz1 < z1 - 0.03) {
            const p0 = [ax + (bx - ax) * 0.14, ay + (by - ay) * 0.14];
            const p1 = [ax + (bx - ax) * 0.86, ay + (by - ay) * 0.86];
            windows.push([
              projectPoint(p0[0], p0[1], wz1, yawDeg, cx, cy, scale),
              projectPoint(p1[0], p1[1], wz1, yawDeg, cx, cy, scale),
              projectPoint(p1[0], p1[1], wz0, yawDeg, cx, cy, scale),
              projectPoint(p0[0], p0[1], wz0, yawDeg, cx, cy, scale),
            ]);
          }
        }
      }

      faces.push({
        pts: [top[i], top[next], bot[next], bot[i]],
        shade: rnx > rny ? "left" : "right",
        depth,
        windows,
      });
    }
  }
  faces.sort((a, b) => a.depth - b.depth);

  const centerDepth =
    (((x0 + x1) / 2) * Math.cos(rad) - ((y0 + y1) / 2) * Math.sin(rad)) +
    (((x0 + x1) / 2) * Math.sin(rad) + ((y0 + y1) / 2) * Math.cos(rad));

  return { top, roofInset, faces, centerDepth };
}

export function Property3DPreview({ parcel, expanded = false, className = "" }) {
  const [yaw, setYaw] = useState(32);
  const dragRef = useRef({ active: false, startX: 0, startYaw: 32, moved: false });

  const palette = statusPalette(parcel?.title_status);
  const footprint = useMemo(() => normalizeBoundary(parcel?.boundary), [parcel?.boundary]);
  const area = Number(parcel?.area_sqm || 1200);
  const landUse = String(parcel?.land_use || "RESIDENTIAL").toUpperCase();
  const isJoint = parcel?.ownership_type === "JOINT";
  const hasOverlap = Boolean(parcel?.overlap_findings?.length);

  const scene = useMemo(() => {
    const cx = 180;
    const cy = expanded ? 148 : 132;
    const scale = expanded ? 78 : 70;
    const plinthBase = -0.14;

    const plotTop = footprint.map(([x, y]) => projectPoint(x, y, 0, yaw, cx, cy, scale));
    const plotBot = footprint.map(([x, y]) => projectPoint(x, y, plinthBase, yaw, cx, cy, scale));

    // Inner landscaped yard / hardscape pad
    const yard = footprint.map(([x, y]) => projectPoint(x * 0.86, y * 0.86, 0.004, yaw, cx, cy, scale));

    // Front approach street strip along bottom-most edge
    const roadStrip = [
      [-1.02, 0.72],
      [1.02, 0.72],
      [1.02, 0.96],
      [-1.02, 0.96],
    ].map(([x, y]) => projectPoint(x, y, -0.01, yaw, cx, cy, scale));

    const rad = (yaw * Math.PI) / 180;
    const plotSides = [];
    for (let i = 0; i < footprint.length; i++) {
      const next = (i + 1) % footprint.length;
      const nx = footprint[next][1] - footprint[i][1];
      const ny = -(footprint[next][0] - footprint[i][0]);
      const rnx = nx * Math.cos(rad) - ny * Math.sin(rad);
      const rny = nx * Math.sin(rad) + ny * Math.cos(rad);
      if (rnx + rny > 0) {
        plotSides.push({
          pts: [plotTop[i], plotTop[next], plotBot[next], plotBot[i]],
          fill: rnx > rny ? palette.plotSideA : palette.plotSideB,
        });
      }
    }

    const hScale = Math.min(1.22, Math.max(0.62, Math.sqrt(area) / 46));
    const blocks = [];

    if (landUse === "COMMERCIAL") {
      blocks.push(
        buildPrism(-0.48, -0.34, 0.48, 0.34, 0, 0.24, yaw, cx, cy, scale, 1),
        buildPrism(-0.32, -0.22, 0.32, 0.22, 0.24, 0.9 * hScale, yaw, cx, cy, scale, 4),
        buildPrism(-0.18, -0.12, 0.18, 0.12, 0.9 * hScale, 1.03 * hScale, yaw, cx, cy, scale, 0)
      );
    } else if (landUse === "INSTITUTIONAL") {
      blocks.push(
        buildPrism(-0.52, -0.38, 0.52, -0.1, 0, 0.44 * hScale, yaw, cx, cy, scale, 2),
        buildPrism(-0.52, -0.1, -0.22, 0.36, 0, 0.36 * hScale, yaw, cx, cy, scale, 2),
        buildPrism(0.22, -0.1, 0.52, 0.36, 0, 0.36 * hScale, yaw, cx, cy, scale, 2)
      );
    } else if (landUse === "MIXED_USE" || isJoint) {
      blocks.push(
        buildPrism(-0.5, -0.34, 0.5, 0.34, 0, 0.18, yaw, cx, cy, scale, 1),
        buildPrism(-0.42, -0.24, -0.04, 0.24, 0.18, 0.72 * hScale, yaw, cx, cy, scale, 3),
        buildPrism(0.06, -0.22, 0.44, 0.24, 0.18, 0.56 * hScale, yaw, cx, cy, scale, 2)
      );
    } else {
      blocks.push(
        buildPrism(-0.44, -0.3, 0.34, 0.26, 0, 0.54 * hScale, yaw, cx, cy, scale, 3),
        buildPrism(-0.26, -0.16, 0.2, 0.14, 0.54 * hScale, 0.68 * hScale, yaw, cx, cy, scale, 0),
        buildPrism(0.22, 0.04, 0.5, 0.32, 0, 0.22 * hScale, yaw, cx, cy, scale, 1)
      );
    }

    blocks.sort((a, b) => a.centerDepth - b.centerDepth);

    // Courtyard trees
    const treeCoords = [
      [-0.64, 0.42],
      [0.62, -0.44],
      [-0.62, -0.45],
    ];
    const trees = treeCoords.map(([tx, ty]) => ({
      trunkBase: projectPoint(tx, ty, 0, yaw, cx, cy, scale),
      canopy: projectPoint(tx, ty, 0.13, yaw, cx, cy, scale),
      shadow: projectPoint(tx + 0.04, ty + 0.04, 0.005, yaw, cx, cy, scale),
    }));

    // Corner survey boundary markers
    const stakes = footprint.map(([x, y]) => ({
      base: projectPoint(x, y, 0, yaw, cx, cy, scale),
      tip: projectPoint(x, y, 0.09, yaw, cx, cy, scale),
    }));

    return { plotTop, plotSides, yard, roadStrip, blocks, trees, stakes };
  }, [footprint, yaw, expanded, area, landUse, isJoint, palette]);

  function onPointerDown(e) {
    if (e.target.closest("button")) return;
    dragRef.current = { active: true, startX: e.clientX, startYaw: yaw, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function onPointerMove(e) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 4) dragRef.current.moved = true;
    setYaw((dragRef.current.startYaw + dx * 0.45 + 360) % 360);
  }

  function onPointerUp(e) {
    if (dragRef.current.moved) {
      // Prevent accidental card click when dragging to orbit
      e.stopPropagation();
    }
    dragRef.current.active = false;
  }

  return (
    <div
      className={`tl-3d-stage ${expanded ? "is-expanded" : ""} ${className}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    >
      <svg
        viewBox="0 0 360 220"
        className="tl-3d-svg"
        role="img"
        aria-label={`3D cadastral model for ${parcel?.ulpin || "land parcel"}`}
      >
        <defs>
          <filter id={`plinth-shadow-${parcel?.id || "p"}`} x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="8" stdDeviation="6" floodColor="#18201d" floodOpacity="0.14" />
          </filter>
        </defs>

        {/* Approach road strip */}
        <polygon points={ptsStr(scene.roadStrip)} fill={palette.road} opacity="0.65" />

        {/* Cadastral land plinth */}
        <g filter={`url(#plinth-shadow-${parcel?.id || "p"})`}>
          {scene.plotSides.map((side, idx) => (
            <polygon
              key={`ps-${idx}`}
              points={ptsStr(side.pts)}
              fill={side.fill}
              stroke="#4d554f"
              strokeOpacity="0.22"
              strokeWidth="0.7"
            />
          ))}
          <polygon
            points={ptsStr(scene.plotTop)}
            fill={palette.plotTop}
            stroke={palette.accent}
            strokeWidth="1.5"
          />
          <polygon points={ptsStr(scene.yard)} fill={palette.lawn} opacity="0.78" />
        </g>

        {/* Boundary overlap hatch */}
        {hasOverlap && (
          <polygon
            points={ptsStr(scene.plotTop.slice(0, 3))}
            fill="rgba(180, 35, 24, 0.14)"
            stroke="#b42318"
            strokeDasharray="3 2"
            strokeWidth="1.1"
          />
        )}

        {/* Trees */}
        {scene.trees.map((t, idx) => (
          <g key={`tree-${idx}`} opacity="0.88">
            <ellipse cx={t.shadow[0]} cy={t.shadow[1]} rx="6" ry="3.2" fill="#18201d" opacity="0.12" />
            <line x1={t.trunkBase[0]} y1={t.trunkBase[1]} x2={t.canopy[0]} y2={t.canopy[1]} stroke="#6b5c49" strokeWidth="1.6" />
            <circle cx={t.canopy[0]} cy={t.canopy[1]} r="6.2" fill={palette.tree} />
            <circle cx={t.canopy[0] - 1.5} cy={t.canopy[1] - 1.5} r="3.4" fill="#ffffff" opacity="0.14" />
          </g>
        ))}

        {/* Architectural 3D Buildings with Window Glazing */}
        <g>
          {scene.blocks.map((block, bIdx) => (
            <g key={`blk-${bIdx}`}>
              {block.faces.map((face, fIdx) => (
                <g key={`bf-${bIdx}-${fIdx}`}>
                  <polygon
                    points={ptsStr(face.pts)}
                    fill={face.shade === "left" ? palette.bldgLeft : palette.bldgRight}
                    stroke="#333935"
                    strokeOpacity="0.22"
                    strokeWidth="0.75"
                  />
                  {face.windows.map((winPts, wIdx) => (
                    <polygon
                      key={`win-${wIdx}`}
                      points={ptsStr(winPts)}
                      fill={palette.glass}
                      opacity={face.shade === "left" ? 0.58 : 0.72}
                    />
                  ))}
                </g>
              ))}
              <polygon
                points={ptsStr(block.top)}
                fill={palette.bldgTop}
                stroke={palette.rim}
                strokeOpacity="0.55"
                strokeWidth="0.9"
              />
              <polygon
                points={ptsStr(block.roofInset)}
                fill={palette.bldgLeft}
                opacity="0.45"
              />
            </g>
          ))}
        </g>

        {/* Corner Survey Boundary Pins */}
        {scene.stakes.map((s, i) => (
          <g key={`stk-${i}`}>
            <line x1={s.base[0]} y1={s.base[1]} x2={s.tip[0]} y2={s.tip[1]} stroke={palette.accent} strokeWidth="1.2" />
            <circle cx={s.tip[0]} cy={s.tip[1]} r="2" fill={palette.accent} stroke="#fff" strokeWidth="0.7" />
          </g>
        ))}
      </svg>

      <div className="tl-3d-hud">
        <span className="tl-3d-chip">{landUse.replaceAll("_", " ")}</span>
        <button
          type="button"
          className="tl-3d-rotate-btn"
          title="Rotate 3D model 45° (or drag)"
          aria-label="Rotate 3D parcel model"
          onClick={(e) => {
            e.stopPropagation();
            setYaw((prev) => (prev + 45) % 360);
          }}
        >
          <RotateCw size={12} />
          {expanded && <span>Rotate</span>}
        </button>
      </div>
    </div>
  );
}
