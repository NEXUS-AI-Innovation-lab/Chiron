import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import OpenSeadragon from "openseadragon";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error
import domtoimage from "dom-to-image";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import DeleteForeverIcon from "@mui/icons-material/DeleteForever";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CropSquareIcon from "@mui/icons-material/CropSquare";
import RadioButtonUncheckedIcon from "@mui/icons-material/RadioButtonUnchecked";
import PolylineIcon from "@mui/icons-material/Polyline";
import TextFieldsIcon from "@mui/icons-material/TextFields";
import PanToolIcon from "@mui/icons-material/PanTool";
import UndoIcon from "@mui/icons-material/Undo";
import CameraAltIcon from "@mui/icons-material/CameraAlt";
import DescriptionIcon from "@mui/icons-material/Description";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import FilterCenterFocusIcon from "@mui/icons-material/FilterCenterFocus";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";
import CloseIcon from "@mui/icons-material/Close";

import OlgaFormPanel from "../features/workflow/components/OlgaFormPanel";
import WorkflowStepper from "../features/workflow/components/WorkflowStepper";
import { STEP_COUNT } from "../features/workflow/steps";
import { useOlgaForm } from "../features/workflow/useOlgaForm";
import { useWorkflow } from "../features/workflow/useWorkflow";
import { useAuth } from "../features/auth/authContext";
import AnalysisCard from "../features/analysis/AnalysisCard";
import {
  aiNucleiOutlines,
  isActive,
  namedZones,
  percent,
  setZoneOpinion,
  withZone,
  tumorColor,
  TUMOR_GRADIENT,
  zoneBadge,
  zoneTitle,
  type AnalysisRegion,
  type AnalysisScope,
  type TumorZone,
} from "../features/analysis/analysisApi";
import ZoneExplanation from "../features/analysis/ZoneExplanation";
import { zoneReportLine } from "../features/analysis/zoneReport";
import { saveWorkflowStep } from "../features/workflow/workflowApi";
import { useAnalysis } from "../features/analysis/useAnalysis";
import ZonesCard, { type ExportedZone } from "../features/zones/ZonesCard";
import { apiFetch } from "../services/http";
import type { Biopsy } from "../services/api";

type ToolType = "move" | "rect" | "circle" | "polygon" | "text";

interface Shape {
  type: ToolType;
  x: number;
  y: number;
  w?: number;
  h?: number;
  radius?: number;
  points?: { x: number; y: number }[];
  text?: string;
  textOffsetX?: number;
  textOffsetY?: number;
  id?: number;
  author?: string;
  /** Tracé de l'utilisateur connecté, d'après le serveur (US-130). */
  mine?: boolean;
}

/** Tracé tel que l'enregistre le serveur. */
type SavedShape = Pick<Shape, "type" | "x" | "y" | "w" | "h" | "radius" | "text" | "points">;

type DrawingSave = "idle" | "saving" | "saved" | "error";

/** Libellé d'une lame dans le sélecteur : nom, rang et date d'import. */
/** Noyaux dessinés au plus à l'écran ; au-delà, la carte de densité. */
const MAX_NUCLEI = 4000;

const slideOption = (slide: Biopsy, index: number, count: number) => {
  const name = (slide.image_url.split("/").pop() ?? slide.image_url).replace(/\.dzi$/i, "");
  const date = slide.created_at
    ? ` · importée le ${new Date(slide.created_at).toLocaleDateString("fr-FR")}`
    : "";
  return `${name} (${index + 1}/${count})${date}`;
};

/** Champs enregistrés d'un tracé ; l'auteur est fixé par le serveur. */
const toSaved = (shape: Shape): SavedShape => ({
  type: shape.type,
  x: shape.x,
  y: shape.y,
  w: shape.w ?? 0,
  h: shape.h ?? 0,
  radius: shape.radius ?? 0,
  text: shape.text ?? "",
  points: shape.points ?? [],
});

export default function Viewer() {
  const navigate = useNavigate();
  const location = useLocation();

  const { profile } = useAuth();
  // Nom affiché sur mes tracés ; le serveur le relit de toute façon dans le jeton.
  const currentUser = profile?.displayName || localStorage.getItem("biopsie_user") || "Moi";

  const searchParams = new URLSearchParams(location.search);
  const rawUrl = searchParams.get("url");
  const patientName = location.state?.patientName || "Patient";
  const folderId = location.state?.folderId || "X-00";
  const defaultDziFilename: string | undefined = location.state?.image_url;
  // Dossier et lame ouverts : le compte rendu est celui du dossier, les
  // tracés sont ceux de la lame (US-130).
  const patientId: number | null = location.state?.patientId ?? null;
  const biopsyId: number | null = location.state?.biopsyId ?? null;
  // Zone exportée à recadrer à l'ouverture, le cas échéant.
  const initialROI = location.state?.roi;
  // Cadrage de la lame précédente, repris au changement de lame (US-046).
  const initialView: { zoom: number; x: number; y: number } | null =
    location.state?.view ?? null;
  const slideLabel = (defaultDziFilename ?? rawUrl ?? "")
    .split("/")
    .pop()
    ?.replace(/\.dzi$/i, "");

  // Panneau du compte rendu ouvert d'emblée (planche 05).
  const [showSidebar, setShowSidebar] = useState(true);
  // Résultat de l'analyse IA affiché sur la lame (carte de densité, noyaux).
  // Calque du résultat IA (planche 05) : la carte (tumorale, ou de densité
  // sans modèle tumoral), les contours des noyaux, ou rien.
  const [aiLayer, setAiLayer] = useState<"carte" | "contours" | "aucun">("carte");
  // Zone dont le panneau montre l'explication (planche 14).
  const [explainedZone, setExplainedZone] = useState<string | null>(null);
  const [zoneBusy, setZoneBusy] = useState(false);
  const [zoneMessage, setZoneMessage] = useState<string | null>(null);
  const [drawingSave, setDrawingSave] = useState<DrawingSave>("idle");
  // Mes tracés tels que le serveur les connaît, pour n'enregistrer qu'un changement.
  const savedMine = useRef<string | null>(null);
  const [, setRedrawToken] = useState(0);

  const [showTexts, setShowTexts] = useState(true);

  // --- COMPTE RENDU DU DOSSIER ---
  // L'avancement vient du serveur : rouvrir le dossier, depuis n'importe
  // laquelle de ses lames, reprend là où le travail s'était arrêté.
  const workflow = useWorkflow(patientId);
  const currentStep = workflow.currentIndex;
  const isWorkflowFinished = workflow.isComplete;

  // Saisie en cours uniquement. Les valeurs déjà enregistrées viennent du
  // serveur : aucune valeur clinique n'est plus inventée par défaut.
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  /** Valeurs affichées : état serveur, recouvert par la saisie en cours. */
  const formValues: Record<string, unknown> = {
    ...workflow.mergedData,
    ...formData,
  };

  const [selectedShapeIndex, setSelectedShapeIndex] = useState<number | null>(null);

  // Outils
  const [currentTool, setCurrentTool] = useState<ToolType>("move");
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [currentDragShape, setCurrentDragShape] = useState<Shape | null>(null);
  const [movingShapeIndex, setMovingShapeIndex] = useState<number | null>(null);
  const [movingTextIndex, setMovingTextIndex] = useState<number | null>(null);

  const [polyPoints, setPolyPoints] = useState<{ x: number; y: number }[]>([]);
  const [pendingTextPos, setPendingTextPos] = useState<{ x: number; y: number } | null>(null);
  const [editingShapeIndex, setEditingShapeIndex] = useState<number | null>(null);
  const [textValue, setTextValue] = useState("");

  const viewerRef = useRef<OpenSeadragon.Viewer | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // --- FORMULAIRE OLGA DE L'ÉTAPE COURANTE ---
  // Le hook gère le chargement, l'annulation des requêtes obsolètes et le
  // repli sur l'instantané JSON Schema si OLGA est indisponible.
  const olgaForm = useOlgaForm(currentStep, true);

  /** Tracé modifiable par l'utilisateur connecté. */
  const isMine = (shape: Shape) => shape.mine ?? (!shape.author || shape.author === currentUser);

  /** Écrit une valeur de formulaire sans capturer un `formData` périmé. */
  const handleFieldChange = (key: string, value: unknown) => {
    setFormData((previous) => ({ ...previous, [key]: value }));
  };

  useEffect(() => {
    if (!rawUrl) return;
    const baseUrl = import.meta.env.VITE_API_URL || "http://localhost:8002";
    const finalTileSource = rawUrl.startsWith("http")
      ? rawUrl
      : `${baseUrl}/dzi_data/${rawUrl}`;

    if (viewerRef.current) viewerRef.current.destroy();

    try {
      const viewer = OpenSeadragon({
        id: "openseadragon-viewer",
        prefixUrl: "https://openseadragon.github.io/openseadragon/images/",
        tileSources: finalTileSource,
        showNavigator: true,
        // Mini-carte de la planche 05 : vignette sombre, zone vue en vert.
        navigatorPosition: "TOP_RIGHT",
        navigatorWidth: "200px",
        navigatorHeight: "128px",
        navigatorBackground: "#0c1117",
        navigatorOpacity: 1,
        // Sinon la mini-carte reste cachée tant que la souris n'a pas survolé la lame.
        navigatorAutoFade: false,
        navigatorBorderColor: "transparent",
        navigatorDisplayRegionColor: "#10b981",
        // Nos propres boutons de zoom et de deplacement remplacent ceux
        // d'OpenSeadragon : les afficher ferait doublon, et leurs images sont
        // chargees depuis un CDN externe (cassees sur un reseau ferme).
        showNavigationControl: false,
        animationTime: 0.5,
        blendTime: 0.1,
        maxZoomPixelRatio: 10,
        gestureSettingsMouse: { clickToZoom: false },
        crossOriginPolicy: "Anonymous",
        showHomeControl: false,
        visibilityRatio: 0,
        constrainDuringPan: false,
        minZoomImageRatio: 0,
      });

      viewerRef.current = viewer;

      const updateOverlay = () => setRedrawToken((n) => n + 1);
      viewer.addHandler("animation", updateOverlay);
      viewer.addHandler("update-viewport", updateOverlay);
      viewer.addHandler("resize", updateOverlay);
      viewer.setMouseNavEnabled(true);

      if (initialROI && initialROI.w > 0) {
        viewer.addHandler("open", function () {
          const roiRect = viewer.viewport.imageToViewportRectangle(
            initialROI.x,
            initialROI.y,
            initialROI.w,
            initialROI.h,
          );
          viewer.viewport.fitBounds(roiRect, true);
        });
      } else if (initialView) {
        // Même cadrage que sur la lame précédente, si ce point existe sur
        // celle-ci ; sinon, la lame entière.
        viewer.addHandler("open", function () {
          const bounds = viewer.world.getHomeBounds();
          const inside =
            initialView.x >= bounds.x &&
            initialView.x <= bounds.x + bounds.width &&
            initialView.y >= bounds.y &&
            initialView.y <= bounds.y + bounds.height;
          if (!inside) return;
          viewer.viewport.zoomTo(initialView.zoom, undefined, true);
          viewer.viewport.panTo(new OpenSeadragon.Point(initialView.x, initialView.y), true);
        });
      }
    } catch (e) {
      console.error("Erreur OSD:", e);
    }
    return () => {
      if (viewerRef.current) viewerRef.current.destroy();
    };
    // Le cadrage initial ne sert qu'à l'ouverture d'une lame : `rawUrl` suffit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawUrl, initialROI]);

  useEffect(() => {
    if (viewerRef.current) {
      const canPan =
        currentTool === "move" &&
        movingShapeIndex === null &&
        movingTextIndex === null;
      viewerRef.current.setMouseNavEnabled(canPan);
    }
  }, [currentTool, movingShapeIndex, movingTextIndex]);

  const getShapeBounds = (shape: Shape) => {
    let minX = shape.x,
      maxX = shape.x,
      minY = shape.y,
      maxY = shape.y;
    if (shape.type === "rect") {
      maxX = shape.x + (shape.w || 0);
      maxY = shape.y + (shape.h || 0);
    } else if (shape.type === "circle") {
      minX = shape.x - (shape.radius || 0);
      maxX = shape.x + (shape.radius || 0);
      minY = shape.y - (shape.radius || 0);
      maxY = shape.y + (shape.radius || 0);
    } else if (
      shape.type === "polygon" &&
      shape.points &&
      shape.points.length > 0
    ) {
      minX = shape.points[0].x;
      maxX = shape.points[0].x;
      minY = shape.points[0].y;
      maxY = shape.points[0].y;
      shape.points.forEach((p) => {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      });
    }
    const cx = minX + (maxX - minX) / 2;
    const cy = minY + (maxY - minY) / 2;
    return { minX, maxX, minY, maxY, cx, cy };
  };

  // --- ANALYSE IA EN ARRIÈRE-PLAN (US-131) ---
  const analysis = useAnalysis(patientId, biopsyId);
  const aiJob = analysis.job;
  const aiResult = aiJob?.status === "terminee" ? aiJob.result : null;
  const tumorMap = aiResult?.tumeur?.cases?.length ? aiResult.tumeur : null;
  const outlinesAvailable = aiResult ? aiNucleiOutlines(aiResult) !== null : false;
  // « Contours » sur une analyse de toute la lame (pas de contours gardés) : la carte.
  const shownLayer = aiLayer === "contours" && !outlinesAvailable ? "carte" : aiLayer;
  // Opacité de la carte de chaleur, réglée par le médecin (US-090).
  const [heatOpacity, setHeatOpacity] = useState(1);
  const explained = tumorMap?.zones?.find((zone) => zone.nom === explainedZone) ?? null;

  /** Lance l'analyse de la zone affichée ou de toute la lame. */
  const startAnalysis = (scope: AnalysisScope) => {
    let region = null;
    const viewer = viewerRef.current;
    if (scope === "zone" && viewer) {
      const shown = viewer.viewport.viewportToImageRectangle(viewer.viewport.getBounds(true));
      const size = viewer.world.getItemAt(0)?.getContentSize();
      const x = Math.max(0, Math.round(shown.x));
      const y = Math.max(0, Math.round(shown.y));
      region = {
        x,
        y,
        width: Math.round(Math.min(shown.x + shown.width, size?.x ?? Infinity) - x),
        height: Math.round(Math.min(shown.y + shown.height, size?.y ?? Infinity) - y),
      };
    }
    setAiLayer("carte");
    setExplainedZone(null);
    void analysis.start(scope, region);
  };

  const handleDownloadSnapshot = () => {
    const node = containerRef.current;
    if (!node) return;
    domtoimage
      .toJpeg(node, {
        quality: 0.95,
        filter: (node: Node) => {
          if (
            node instanceof HTMLElement &&
            node.classList.contains("ui-layer")
          )
            return false;
          return true;
        },
      })
      .then((dataUrl: string) => {
        const link = document.createElement("a");
        link.download = `annotation_${patientName}.jpg`;
        link.href = dataUrl;
        link.click();
      });
  };

  const handleUndo = () => {
    const myShapes = shapes
      .map((s, i) => ({ ...s, originalIndex: i }))
      .filter((s) => isMine(s));
    if (myShapes.length === 0) return;
    const lastMyShape = myShapes[myShapes.length - 1];
    const newShapes = shapes.filter((_, i) => i !== lastMyShape.originalIndex);
    setShapes(newShapes);
  };

  const handleDeleteAll = () => {
    if (confirm("Voulez-vous supprimer VOS annotations ?")) {
      setShapes((prev) => prev.filter((s) => !isMine(s)));
      setSelectedShapeIndex(null);
    }
  };

  const handleZoomBy = (factor: number) => {
    if (!viewerRef.current) return;
    const viewport = viewerRef.current.viewport;
    const center = viewport.getCenter();
    viewport.zoomBy(factor, center);
    viewport.applyConstraints();
  };

  const handleZoomIn = () => handleZoomBy(1.15);
  const handleZoomOut = () => handleZoomBy(0.85);

  const getCoords = (e: React.MouseEvent) => {
    const rect = document
      .getElementById("osd-container")!
      .getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleTextMouseDown = (e: React.MouseEvent, index: number) => {
    if (currentTool !== "move") return;
    if (!isMine(shapes[index])) return;
    e.stopPropagation();
    e.preventDefault();
    setMovingTextIndex(index);
    const { x, y } = getCoords(e);
    setDragStart({ x, y });
  };

  const handleShapeMouseDown = (e: React.MouseEvent, index: number) => {
    setSelectedShapeIndex(index);

    if (currentTool === "text") {
      e.stopPropagation();
      e.preventDefault();
      const { x, y } = getCoords(e);
      setPendingTextPos({ x, y });
      setTextValue("");
      return;
    }

    if (currentTool !== "move") return;
    // Sans cela, le calque parent reçoit le clic et efface la sélection.
    e.stopPropagation();
    if (!isMine(shapes[index])) return;

    if (shapes[index].type !== "text") {
      return;
    }

    e.stopPropagation();
    e.preventDefault();
    setMovingShapeIndex(index);
    const { x, y } = getCoords(e);
    setDragStart({ x, y });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (movingShapeIndex !== null || movingTextIndex !== null) return;
    if (!viewerRef.current) return;
    if (editingShapeIndex !== null) return;

    if (currentTool === "move" && !pendingTextPos) {
      setSelectedShapeIndex(null);
      return;
    }

    const { x, y } = getCoords(e);

    if (currentTool === "text") {
      setPendingTextPos({ x, y });
      setTextValue("");
      return;
    }

    if (currentTool === "polygon") {
      setPolyPoints((prev) => [...prev, { x, y }]);
      return;
    }

    setDragStart({ x, y });
    setCurrentDragShape({ type: currentTool, x, y, w: 0, h: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragStart) return;
    const { x: currentX, y: currentY } = getCoords(e);

    if (movingTextIndex !== null && viewerRef.current) {
      const shape = shapes[movingTextIndex];
      const pStart = viewerRef.current.viewport.viewerElementToImageCoordinates(
        new OpenSeadragon.Point(dragStart.x, dragStart.y),
      );
      const pEnd = viewerRef.current.viewport.viewerElementToImageCoordinates(
        new OpenSeadragon.Point(currentX, currentY),
      );
      const deltaX = pEnd.x - pStart.x;
      const deltaY = pEnd.y - pStart.y;

      let newOffsetX = (shape.textOffsetX || 0) + deltaX;
      let newOffsetY = (shape.textOffsetY || 0) + deltaY;

      const { minX, maxX, minY, maxY, cx, cy } = getShapeBounds(shape);
      const padding = 0.05;
      const pMinX = minX - padding;
      const pMaxX = maxX + padding;
      const pMinY = minY - padding;
      const pMaxY = maxY + padding;

      let absoluteTextX = cx + newOffsetX;
      let absoluteTextY = cy + newOffsetY;

      if (
        absoluteTextX > pMinX &&
        absoluteTextX < pMaxX &&
        absoluteTextY > pMinY &&
        absoluteTextY < pMaxY
      ) {
        const distLeft = absoluteTextX - pMinX;
        const distRight = pMaxX - absoluteTextX;
        const distTop = absoluteTextY - pMinY;
        const distBottom = pMaxY - absoluteTextY;

        const minDist = Math.min(distLeft, distRight, distTop, distBottom);

        if (minDist === distLeft) absoluteTextX = pMinX;
        else if (minDist === distRight) absoluteTextX = pMaxX;
        else if (minDist === distTop) absoluteTextY = pMinY;
        else if (minDist === distBottom) absoluteTextY = pMaxY;

        newOffsetX = absoluteTextX - cx;
        newOffsetY = absoluteTextY - cy;
      }

      const newShapes = [...shapes];
      newShapes[movingTextIndex] = {
        ...shape,
        textOffsetX: newOffsetX,
        textOffsetY: newOffsetY,
      };
      setShapes(newShapes);
      setDragStart({ x: currentX, y: currentY });
      return;
    }

    if (movingShapeIndex !== null && viewerRef.current) {
      const shape = shapes[movingShapeIndex];

      if (shape.type === "text") {
        const pStart =
          viewerRef.current.viewport.viewerElementToImageCoordinates(
            new OpenSeadragon.Point(dragStart.x, dragStart.y),
          );
        const pEnd = viewerRef.current.viewport.viewerElementToImageCoordinates(
          new OpenSeadragon.Point(currentX, currentY),
        );
        const deltaX = pEnd.x - pStart.x;
        const deltaY = pEnd.y - pStart.y;

        const currentW = shape.w != null && shape.w !== 0 ? shape.w : shape.x;
        const currentH = shape.h != null && shape.h !== 0 ? shape.h : shape.y;

        const newShapes = [...shapes];
        newShapes[movingShapeIndex] = {
          ...shape,
          w: currentW + deltaX,
          h: currentH + deltaY,
        };
        setShapes(newShapes);
        setDragStart({ x: currentX, y: currentY });
      }
      return;
    }

    if (currentDragShape) {
      const w = Math.abs(currentX - dragStart.x);
      const h = Math.abs(currentY - dragStart.y);
      const x = Math.min(currentX, dragStart.x);
      const y = Math.min(currentY, dragStart.y);
      let radius = 0;
      if (currentTool === "circle")
        radius = Math.sqrt(
          Math.pow(currentX - dragStart.x, 2) +
            Math.pow(currentY - dragStart.y, 2),
        );
      setCurrentDragShape({ ...currentDragShape, x, y, w, h, radius });
    }
  };

  const handleMouseUp = () => {
    if (movingShapeIndex !== null) {
      setMovingShapeIndex(null);
      setDragStart(null);
      return;
    }
    if (movingTextIndex !== null) {
      setMovingTextIndex(null);
      setDragStart(null);
      return;
    }

    if (currentTool === "polygon") return;
    if (!currentDragShape || !viewerRef.current) {
      setDragStart(null);
      setCurrentDragShape(null);
      return;
    }
    const p1 = viewerRef.current.viewport.viewerElementToImageCoordinates(
      new OpenSeadragon.Point(currentDragShape.x, currentDragShape.y),
    );
    const eligibleW = currentDragShape.w ?? 0;
    const eligibleH = currentDragShape.h ?? 0;
    const p2 = viewerRef.current.viewport.viewerElementToImageCoordinates(
      new OpenSeadragon.Point(
        currentDragShape.x + eligibleW,
        currentDragShape.y + eligibleH,
      ),
    );

    const newShape: Shape = {
      type: currentTool,
      x: p1.x,
      y: p1.y,
      w: p2.x - p1.x,
      h: p2.y - p1.y,
      radius: viewerRef.current.viewport.deltaPointsFromPixels(
        new OpenSeadragon.Point(currentDragShape.radius || 0, 0),
      ).x,
      author: currentUser,
      mine: true,
    };

    if (
      (newShape.w && newShape.w > 5) ||
      (newShape.radius && newShape.radius > 5)
    ) {
      setShapes((prev) => {
        const next = [...prev, newShape];
        setSelectedShapeIndex(next.length - 1);
        return next;
      });
    }
    setDragStart(null);
    setCurrentDragShape(null);
  };

  const handleDoubleClick = () => {
    if (
      currentTool === "polygon" &&
      polyPoints.length > 2 &&
      viewerRef.current
    ) {
      const imagePoints = polyPoints.map((p) => {
        const pt = viewerRef.current!.viewport.viewerElementToImageCoordinates(
          new OpenSeadragon.Point(p.x, p.y),
        );
        return { x: pt.x, y: pt.y };
      });
      setShapes((prev) => {
        const next = [
          ...prev,
          {
            type: "polygon" as ToolType,
            x: 0,
            y: 0,
            w: 0,
            h: 0,
            points: imagePoints,
            author: currentUser,
            mine: true,
          },
        ];
        setSelectedShapeIndex(next.length - 1);
        return next;
      });
      setPolyPoints([]);
    }
  };

  const confirmText = () => {
    if (editingShapeIndex !== null) {
      const newShapes = [...shapes];
      if (textValue.trim() !== "") {
        newShapes[editingShapeIndex].text = textValue;
        if (newShapes[editingShapeIndex].textOffsetX === undefined) {
          const { minY, cy } = getShapeBounds(newShapes[editingShapeIndex]);
          newShapes[editingShapeIndex].textOffsetX = 0;
          newShapes[editingShapeIndex].textOffsetY = minY - cy - 0.05;
        }
      } else {
        if (newShapes[editingShapeIndex].type === "text") {
          newShapes.splice(editingShapeIndex, 1);
        }
      }
      setShapes(newShapes);
      setEditingShapeIndex(null);
      setTextValue("");
      setCurrentTool("move");
      return;
    }

    if (pendingTextPos && textValue.trim() !== "" && viewerRef.current) {
      const ptAnchor =
        viewerRef.current.viewport.viewerElementToImageCoordinates(
          new OpenSeadragon.Point(pendingTextPos.x, pendingTextPos.y),
        );

      const ptText = viewerRef.current.viewport.viewerElementToImageCoordinates(
        new OpenSeadragon.Point(pendingTextPos.x + 60, pendingTextPos.y - 60),
      );

      setShapes((prev) => [
        ...prev,
        {
          type: "text",
          x: ptAnchor.x,
          y: ptAnchor.y,
          w: ptText.x,
          h: ptText.y,
          text: textValue,
          author: currentUser,
          mine: true,
        },
      ]);
    }
    setPendingTextPos(null);
    setCurrentTool("move");
  };

  const startEditingText = (index: number) => {
    if (!isMine(shapes[index])) return;
    setEditingShapeIndex(index);
    setTextValue(shapes[index].text || "");
  };

  const renderShapesBackground = () => {
    if (!viewerRef.current) return null;
    return shapes.map((shape, idx) => {
      if (shape.type === "text") return null;

      const p1 = viewerRef.current!.viewport.imageToViewerElementCoordinates(
        new OpenSeadragon.Point(shape.x, shape.y),
      );
      const p2 = viewerRef.current!.viewport.imageToViewerElementCoordinates(
        new OpenSeadragon.Point(
          shape.x + (shape.w || 0),
          shape.y + (shape.h || 0),
        ),
      );
      const sx = p1.x,
        sy = p1.y,
        sw = p2.x - p1.x,
        sh = p2.y - p1.y;

      const isMe = isMine(shape);
      const strokeColor = isMe ? "#10b981" : "#f59e0b";
      const fillColor = isMe
        ? "rgba(16, 185, 129, 0.3)"
        : "rgba(245, 158, 11, 0.3)";

      const cursorStyleShape = currentTool === "text" ? "crosshair" : "default";

      const isSelected = idx === selectedShapeIndex;
      const strokeW = isSelected ? "5" : "3";

      if (shape.type === "rect") {
        return (
          <rect
            key={`bg-${idx}`}
            x={sx}
            y={sy}
            width={sw}
            height={sh}
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={strokeW}
            strokeDasharray={isSelected ? "8" : "0"}
            onMouseDown={(e) => handleShapeMouseDown(e, idx)}
            style={{ cursor: cursorStyleShape, pointerEvents: "auto" }}
          />
        );
      }
      if (shape.type === "circle") {
        const pr = viewerRef.current!.viewport.deltaPixelsFromPoints(
          new OpenSeadragon.Point(shape.radius || 0, 0),
        );
        return (
          <circle
            key={`bg-${idx}`}
            cx={sx}
            cy={sy}
            r={pr.x}
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={strokeW}
            strokeDasharray={isSelected ? "8" : "0"}
            onMouseDown={(e) => handleShapeMouseDown(e, idx)}
            style={{ cursor: cursorStyleShape, pointerEvents: "auto" }}
          />
        );
      }
      if (shape.type === "polygon" && shape.points) {
        const pts = shape.points
          .map((pt) => {
            const s =
              viewerRef.current!.viewport.imageToViewerElementCoordinates(
                new OpenSeadragon.Point(pt.x, pt.y),
              );
            return `${s.x},${s.y}`;
          })
          .join(" ");
        return (
          <polygon
            key={`bg-${idx}`}
            points={pts}
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth={strokeW}
            strokeDasharray={isSelected ? "8" : "0"}
            onMouseDown={(e) => handleShapeMouseDown(e, idx)}
            style={{ cursor: cursorStyleShape, pointerEvents: "auto" }}
          />
        );
      }
      return null;
    });
  };

  /**
   * Résultat de l'analyse sur la lame (planche 05) :
   * - « Carte » : la carte tumorale (ou, sans elle, la densité de noyaux par
   *   tuile) ; avec une zone expliquée, les contours de ses noyaux ;
   * - « Contours » : le contour de chaque noyau détecté.
   */
  const renderAiLayer = () => {
    const viewer = viewerRef.current;
    if (!viewer || !aiResult || shownLayer === "aucun") return null;
    if (shownLayer === "carte") {
      if (!tumorMap) return renderDensity();
      return [...renderTumorLayer(), ...((explained && renderNuclei(explained)) || [])];
    }
    return renderNuclei(null) ?? renderDensity();
  };

  const toScreen = (x: number, y: number) =>
    viewerRef.current!.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(x, y));

  /** Densité de noyaux : une case par tuile, d'autant plus verte qu'elle en compte. */
  const renderDensity = () => {
    if (!aiResult) return [];
    const max = Math.max(1, ...aiResult.grid.map((cell) => cell.count));
    return aiResult.grid.map((cell, index) => {
      const a = toScreen(cell.x, cell.y);
      const b = toScreen(cell.x + cell.w, cell.y + cell.h);
      return (
        <rect
          key={`densite-${index}`}
          x={a.x}
          y={a.y}
          width={Math.max(0, b.x - a.x)}
          height={Math.max(0, b.y - a.y)}
          fill="#10b981"
          fillOpacity={(0.08 + 0.55 * (cell.count / max)) * heatOpacity}
          style={{ pointerEvents: "none" }}
        />
      );
    });
  };

  /**
   * Contours des noyaux visibles, ceux d'une zone seulement si `zone` est
   * donnée. `null` au-delà de MAX_NUCLEI à l'écran : un dessin tronqué
   * laisserait croire qu'une partie du tissu n'a pas de noyaux.
   */
  const renderNuclei = (zone: TumorZone | null) => {
    const viewer = viewerRef.current;
    const outlines = aiResult ? aiNucleiOutlines(aiResult) : null;
    if (!viewer || !outlines) return null;
    const bounds = viewer.viewport.viewportToImageRectangle(viewer.viewport.getBounds(true));
    let inZone: ((x: number, y: number) => boolean) | null = null;
    if (zone?.cellules && tumorMap?.origine && tumorMap.pas_px) {
      const cells = new Set(zone.cellules.map(([gx, gy]) => `${gx},${gy}`));
      const { x: ox, y: oy } = tumorMap.origine;
      const step = tumorMap.pas_px;
      inZone = (x, y) => cells.has(`${Math.floor((x - ox) / step)},${Math.floor((y - oy) / step)}`);
    }
    const visible = outlines.filter(
      (flat) =>
        flat[0] >= bounds.x &&
        flat[0] <= bounds.x + bounds.width &&
        flat[1] >= bounds.y &&
        flat[1] <= bounds.y + bounds.height &&
        (!inZone || inZone(flat[0], flat[1])),
    );
    if (visible.length > MAX_NUCLEI) return null;
    return visible.map((flat, index) => {
      if (flat.length < 6) {
        // Analyse antérieure aux contours : seul le centre est connu.
        const point = toScreen(flat[0], flat[1]);
        return (
          <circle
            key={`noyau-${index}`}
            cx={point.x}
            cy={point.y}
            r={3}
            fill="none"
            stroke="#ffffff"
            strokeWidth={1.5}
            style={{ pointerEvents: "none" }}
          />
        );
      }
      const path: string[] = [];
      for (let i = 0; i + 1 < flat.length; i += 2) {
        const point = toScreen(flat[i], flat[i + 1]);
        path.push(`${point.x.toFixed(1)},${point.y.toFixed(1)}`);
      }
      return (
        <polygon
          key={`noyau-${index}`}
          points={path.join(" ")}
          fill="rgba(255, 255, 255, 0.12)"
          stroke="#ffffff"
          strokeOpacity={0.9}
          strokeWidth={1.5}
          strokeLinejoin="round"
          style={{ pointerEvents: "none" }}
        />
      );
    });
  };

  /**
   * Carte tumorale (planche 05) : chaque case de tissu prend la couleur de
   * sa probabilité ; les zones sont entourées (trait plein : suspecte,
   * pointillé : à vérifier) et portent « % ± incertitude ».
   */
  const renderTumorLayer = () => {
    const viewer = viewerRef.current;
    const map = tumorMap;
    if (!viewer || !map?.cases || !map.origine || !map.pas_px) return [];
    const { x: ox, y: oy } = map.origine;
    const step = map.pas_px;
    const bounds = viewer.viewport.viewportToImageRectangle(viewer.viewport.getBounds(true));

    const cells = map.cases
      .filter(([gx, gy]) => {
        const x = ox + gx * step;
        const y = oy + gy * step;
        return (
          x + step >= bounds.x &&
          x <= bounds.x + bounds.width &&
          y + step >= bounds.y &&
          y <= bounds.y + bounds.height
        );
      })
      .map(([gx, gy, probability]) => {
        const a = toScreen(ox + gx * step, oy + gy * step);
        const b = toScreen(ox + (gx + 1) * step, oy + (gy + 1) * step);
        return (
          <rect
            key={`tumeur-${gx}-${gy}`}
            x={a.x}
            y={a.y}
            // +0,5 px : pas de liseré entre deux cases voisines.
            width={Math.max(0, b.x - a.x + 0.5)}
            height={Math.max(0, b.y - a.y + 0.5)}
            fill={tumorColor(probability)}
            // Une case peu suspecte reste discrète : le tissu doit rester lisible.
            fillOpacity={(0.3 + 0.35 * probability) * heatOpacity}
            style={{ pointerEvents: "none" }}
          />
        );
      });

    const zones = (map.zones ?? []).map((zone) => {
      const check = zone.statut === "a_verifier";
      const color = check ? "#d9a24f" : "#c94b4b";
      const dimmed =
        zone.avis?.valeur === "faux_positif" || (explained !== null && explained.nom !== zone.nom);
      const topLeft = toScreen(zone.bbox.x, zone.bbox.y);
      const bottomRight = toScreen(zone.bbox.x + zone.bbox.width, zone.bbox.y + zone.bbox.height);
      // Contour exact : chaque bord de case qui ne touche pas une autre case
      // de la zone. Sans la liste des cases, son cadre.
      let outline: string;
      if (zone.cellules?.length) {
        const inside = new Set(zone.cellules.map(([gx, gy]) => `${gx},${gy}`));
        const edges: string[] = [];
        const corner = (gx: number, gy: number) => {
          const point = toScreen(ox + gx * step, oy + gy * step);
          return `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
        };
        for (const [gx, gy] of zone.cellules) {
          if (!inside.has(`${gx},${gy - 1}`)) edges.push(`M${corner(gx, gy)}L${corner(gx + 1, gy)}`);
          if (!inside.has(`${gx},${gy + 1}`)) edges.push(`M${corner(gx, gy + 1)}L${corner(gx + 1, gy + 1)}`);
          if (!inside.has(`${gx - 1},${gy}`)) edges.push(`M${corner(gx, gy)}L${corner(gx, gy + 1)}`);
          if (!inside.has(`${gx + 1},${gy}`)) edges.push(`M${corner(gx + 1, gy)}L${corner(gx + 1, gy + 1)}`);
        }
        outline = edges.join("");
      } else {
        outline = `M${topLeft.x} ${topLeft.y}H${bottomRight.x}V${bottomRight.y}H${topLeft.x}Z`;
      }
      // Étiquette au-dessus de la zone : alignée à gauche, centrée pour une
      // petite zone (plus étroite que l'étiquette).
      const labelWidth = 150;
      const labelX = zone.petite ? (topLeft.x + bottomRight.x) / 2 - labelWidth / 2 : topLeft.x;
      return (
        <g
          key={`zone-suspecte-${zone.nom}`}
          opacity={dimmed ? 0.4 : 1}
          style={{ pointerEvents: "none" }}
        >
          <path
            d={outline}
            fill="none"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="square"
            strokeDasharray={check ? "6 4" : undefined}
          />
          <foreignObject x={labelX} y={topLeft.y - 38} width={labelWidth} height={32}>
            <div className={`flex h-full items-end ${zone.petite ? "justify-center" : "justify-start"}`}>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border-2 border-[#0c1117] px-2.5 py-0.5 text-[12px] font-semibold ${
                  check ? "bg-warn text-[#241703]" : "bg-danger text-white"
                }`}
              >
                <b className="font-bold">{zoneBadge(zone)}</b>
                {percent(zone.proba_moy)} ± {Math.round(zone.incertitude * 100)}
              </span>
            </div>
          </foreignObject>
        </g>
      );
    });
    return [...cells, ...zones];
  };

  /** Recadre la lame sur une région (zone suspecte de l'analyse IA). */
  const focusRegion = (region: AnalysisRegion) => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    const margin = Math.max(region.width, region.height) * 0.25;
    viewer.viewport.fitBounds(
      viewer.viewport.imageToViewportRectangle(
        region.x - margin,
        region.y - margin,
        region.width + 2 * margin,
        region.height + 2 * margin,
      ),
    );
  };

  /** Ouvre l'explication d'une zone (planche 14) et y recadre la lame. */
  const explainZone = (zone: TumorZone) => {
    setExplainedZone(zone.nom);
    setZoneMessage(null);
    setAiLayer("carte");
    setShowSidebar(true);
    focusRegion(zone.bbox);
  };

  /**
   * Avis du praticien sur la zone expliquée. « Ajouter au compte rendu »
   * écrit la zone dans les observations microscopiques si l'étape est
   * ouverte ; « Faux positif » l'écarte (un second clic annule).
   */
  const reviewZone = async (zone: TumorZone, avis: "retenue" | "faux_positif") => {
    if (!aiJob || !tumorMap) return;
    setZoneBusy(true);
    setZoneMessage(null);
    try {
      const value = avis === "faux_positif" && zone.avis?.valeur === "faux_positif" ? null : avis;
      analysis.replace(withZone(aiJob, await setZoneOpinion(aiJob.id, zone.nom, value)));
      if (value === "faux_positif") setZoneMessage("Zone écartée comme faux positif.");
      if (value === null) setZoneMessage("Avis retiré.");
      if (value === "retenue") {
        const state = workflow.state;
        const micro = state?.steps.find((step) => step.step === "microscopie");
        if (patientId && state && micro && micro.position <= state.max_reached_position) {
          const previous = typeof micro.data.microObs === "string" ? micro.data.microObs.trim() : "";
          const line = zoneReportLine(zone, tumorMap);
          if (!previous.includes(line)) {
            await saveWorkflowStep(
              patientId,
              "microscopie",
              { ...micro.data, microObs: previous ? `${previous}\n${line}` : line },
              false,
            );
            workflow.reload();
          }
          setZoneMessage("Zone ajoutée aux observations microscopiques du compte rendu.");
        } else {
          setZoneMessage(
            "Zone retenue. Les observations microscopiques s'ouvrent à l'étape 3 : validez les étapes précédentes, puis ajoutez-la depuis cette explication.",
          );
        }
      }
    } catch {
      setZoneMessage("L'avis n'a pas pu être enregistré. Réessayez.");
    } finally {
      setZoneBusy(false);
    }
  };

  /** Barre d'échelle : une longueur ronde de 70 px au moins à l'écran. */
  const scaleBar = (() => {
    const viewer = viewerRef.current;
    const mpp = tumorMap?.mpp ?? aiResult?.pixel_size_um;
    if (!viewer || !mpp || !viewer.world.getItemCount()) return null;
    const pxPerUm = (toScreen(1000, 0).x - toScreen(0, 0).x) / 1000 / mpp;
    if (!(pxPerUm > 0)) return null;
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
    const um = steps.find((value) => value * pxPerUm >= 70) ?? steps[steps.length - 1];
    return { label: um >= 1000 ? `${um / 1000} mm` : `${um} µm`, width: um * pxPerUm };
  })();

  const renderTextOverlays = () => {
    if (!viewerRef.current) return null;
    return shapes.map((shape, idx) => {
      const isMe = isMine(shape);
      const strokeColor = isMe ? "#10b981" : "#f59e0b";
      const textColor = isMe ? "#facc15" : "#f87171";

      if (shape.type === "text") {
        if (editingShapeIndex === idx || !showTexts || !shape.text) return null;

        const pAnchor =
          viewerRef.current!.viewport.imageToViewerElementCoordinates(
            new OpenSeadragon.Point(shape.x, shape.y),
          );
        const isTextMoved =
          shape.w != null &&
          shape.h != null &&
          (shape.w !== 0 || shape.h !== 0);
        const tX = isTextMoved ? shape.w! : shape.x;
        const tY = isTextMoved ? shape.h! : shape.y;
        const pText =
          viewerRef.current!.viewport.imageToViewerElementCoordinates(
            new OpenSeadragon.Point(tX, tY),
          );

        const textWidth = shape.text.length * 10 + 24;

        return (
          <g key={`fg-${idx}`}>
            <line
              x1={pAnchor.x}
              y1={pAnchor.y}
              x2={pText.x}
              y2={pText.y}
              stroke={strokeColor}
              strokeWidth="2"
              strokeDasharray="4"
              style={{ pointerEvents: "none", opacity: 0.8 }}
            />
            <circle cx={pAnchor.x} cy={pAnchor.y} r="4" fill={strokeColor} />

            <text
              x={pText.x}
              y={pText.y - 20}
              fill={strokeColor}
              fontSize="12"
              fontWeight="bold"
              textAnchor="middle"
              style={{ pointerEvents: "none", textShadow: "1px 1px 2px black" }}
            >
              {shape.author}
            </text>

            <rect
              x={pText.x - textWidth / 2}
              y={pText.y - 13}
              width={textWidth}
              height="26"
              fill="rgba(15, 23, 42, 0.8)"
              rx="6"
              style={{ pointerEvents: "none" }}
            />

            <text
              x={pText.x}
              y={pText.y}
              fill={textColor}
              fontSize="16"
              fontWeight="bold"
              textAnchor="middle"
              alignmentBaseline="middle"
              onMouseDown={(e) => handleShapeMouseDown(e, idx)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                startEditingText(idx);
              }}
              style={{
                textShadow: "2px 2px 4px black",
                cursor: isMe && currentTool === "move" ? "grab" : "crosshair",
                pointerEvents: "auto",
                userSelect: "none",
              }}
            >
              {shape.text}
            </text>
          </g>
        );
      } else {
        const p1 = viewerRef.current!.viewport.imageToViewerElementCoordinates(
          new OpenSeadragon.Point(shape.x, shape.y),
        );
        let authorX = p1.x,
          authorY = p1.y;
        if (shape.type === "circle") {
          const pr = viewerRef.current!.viewport.deltaPixelsFromPoints(
            new OpenSeadragon.Point(shape.radius || 0, 0),
          );
          authorX -= pr.x;
          authorY -= pr.x;
        } else if (
          shape.type === "polygon" &&
          shape.points &&
          shape.points.length > 0
        ) {
          const sFirst =
            viewerRef.current!.viewport.imageToViewerElementCoordinates(
              new OpenSeadragon.Point(shape.points[0].x, shape.points[0].y),
            );
          authorX = sFirst.x;
          authorY = sFirst.y;
        }

        const authorNode =
          shape.author && showTexts ? (
            <text
              x={authorX}
              y={authorY - 5}
              fill={strokeColor}
              fontSize="14"
              fontWeight="bold"
              style={{ pointerEvents: "none", textShadow: "1px 1px 2px black" }}
            >
              {shape.author}
            </text>
          ) : null;

        let attachedNode = null;
        if (showTexts && shape.text && editingShapeIndex !== idx) {
          const { cx, cy, minY } = getShapeBounds(shape);

          let offsetX = shape.textOffsetX;
          let offsetY = shape.textOffsetY;

          if (offsetX === undefined || offsetY === undefined) {
            offsetX = 0;
            offsetY = minY - cy - 0.05;
          }

          const textImgX = cx + offsetX;
          const textImgY = cy + offsetY;

          const ptCenterScreen =
            viewerRef.current!.viewport.imageToViewerElementCoordinates(
              new OpenSeadragon.Point(cx, cy),
            );
          const ptTextScreen =
            viewerRef.current!.viewport.imageToViewerElementCoordinates(
              new OpenSeadragon.Point(textImgX, textImgY),
            );

          const textWidth = shape.text.length * 9 + 20;

          attachedNode = (
            <g>
              <line
                x1={ptCenterScreen.x}
                y1={ptCenterScreen.y}
                x2={ptTextScreen.x}
                y2={ptTextScreen.y}
                stroke={textColor}
                strokeWidth="2"
                strokeDasharray="6,4"
                style={{ pointerEvents: "none", opacity: 0.8 }}
              />
              <rect
                x={ptTextScreen.x - textWidth / 2}
                y={ptTextScreen.y - 15}
                width={textWidth}
                height="30"
                fill="rgba(15, 23, 42, 0.7)"
                rx="6"
                style={{ pointerEvents: "none" }}
              />
              <text
                x={ptTextScreen.x}
                y={ptTextScreen.y}
                fill={textColor}
                fontSize="16"
                fontWeight="bold"
                textAnchor="middle"
                alignmentBaseline="middle"
                onMouseDown={(e) => handleTextMouseDown(e, idx)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  startEditingText(idx);
                }}
                style={{
                  cursor: isMe && currentTool === "move" ? "grab" : "pointer",
                  pointerEvents: "auto",
                  userSelect: "none",
                }}
              >
                {shape.text}
              </text>
            </g>
          );
        }

        if (authorNode || attachedNode) {
          return (
            <g key={`fg-${idx}`}>
              {authorNode}
              {attachedNode}
            </g>
          );
        }
        return null;
      }
    });
  };

  // --- LAMES DU DOSSIER (US-046) ---
  const [slides, setSlides] = useState<Biopsy[]>([]);
  useEffect(() => {
    if (!patientId) return;
    let active = true;
    const baseUrl = import.meta.env.VITE_API_URL || "http://localhost:8002";
    apiFetch(`${baseUrl}/patients/${patientId}/biopsies`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data: Biopsy[]) => active && setSlides(data))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [patientId]);

  /** Ouvre une autre lame du dossier en gardant le cadrage si possible. */
  const switchSlide = (nextId: number) => {
    const next = slides.find((slide) => slide.id === nextId);
    if (!next || next.id === biopsyId) return;
    const viewport = viewerRef.current?.viewport;
    const center = viewport?.getCenter();
    setSelectedShapeIndex(null);
    setDrawingSave("idle");
    navigate(`/viewer?url=${encodeURIComponent(next.image_url)}`, {
      replace: true,
      state: {
        ...location.state,
        biopsyId: next.id,
        image_url: next.image_url,
        roi: null,
        view: viewport && center ? { zoom: viewport.getZoom(), x: center.x, y: center.y } : null,
      },
    });
  };

  // --- ZONES EXPORTÉES (US-132) ---
  // L'export part du rectangle sélectionné, quel que soit son sens de tracé.
  const selected = selectedShapeIndex !== null ? shapes[selectedShapeIndex] : null;
  const selection =
    selected && selected.type === "rect" && selected.w && selected.h
      ? {
          x: Math.round(Math.min(selected.x, selected.x + selected.w)),
          y: Math.round(Math.min(selected.y, selected.y + selected.h)),
          width: Math.round(Math.abs(selected.w)),
          height: Math.round(Math.abs(selected.h)),
        }
      : null;

  /** Recadre la lame sur une zone exportée, en changeant de lame si besoin. */
  const openZone = (zone: ExportedZone) => {
    const other = zone.biopsy_id && zone.biopsy_id !== biopsyId
      ? slides.find((slide) => slide.id === zone.biopsy_id)
      : null;
    if (other) {
      navigate(`/viewer?url=${encodeURIComponent(other.image_url)}`, {
        replace: true,
        state: { ...location.state, biopsyId: other.id, image_url: other.image_url, roi: zone.roi, view: null },
      });
      return;
    }
    const viewer = viewerRef.current;
    if (!viewer) return;
    const { x, y, w, h } = zone.roi;
    viewer.viewport.fitBounds(viewer.viewport.imageToViewportRectangle(x, y, w, h));
  };

  // --- TRACÉS DE LA LAME (US-130) ---
  // Chargés à l'ouverture, tous auteurs confondus ; seuls les miens sont
  // ensuite enregistrés, automatiquement, peu après chaque changement.
  useEffect(() => {
    if (!biopsyId) return;
    let active = true;
    // Rien à enregistrer tant que les tracés de cette lame ne sont pas chargés.
    savedMine.current = null;
    const baseUrl = import.meta.env.VITE_API_URL || "http://localhost:8002";
    apiFetch(`${baseUrl}/biopsies/${biopsyId}/drawings`)
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data: Shape[]) => {
        if (!active) return;
        setShapes(data);
        savedMine.current = JSON.stringify(data.filter((shape) => shape.mine).map(toSaved));
      })
      .catch(() => active && setDrawingSave("error"));
    return () => {
      active = false;
    };
  }, [biopsyId]);

  const mineJson = JSON.stringify(shapes.filter(isMine).map(toSaved));
  useEffect(() => {
    // Rien à faire avant le premier chargement, ni sans changement.
    if (!biopsyId || savedMine.current === null || mineJson === savedMine.current) return;
    const timer = window.setTimeout(async () => {
      setDrawingSave("saving");
      const baseUrl = import.meta.env.VITE_API_URL || "http://localhost:8002";
      try {
        const res = await apiFetch(`${baseUrl}/biopsies/${biopsyId}/drawings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: mineJson,
        });
        if (!res.ok) throw new Error(String(res.status));
        savedMine.current = mineJson;
        setDrawingSave("saved");
      } catch {
        setDrawingSave("error");
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [mineJson, biopsyId]);

  // --- NAVIGATION DU WORKFLOW ---
  // « Suivant » persiste l'étape puis laisse le serveur décider de la
  // transition : si elle est refusée, l'interface ne bouge pas.
  const handleNextWorkflowStep = async () => {
    const fields = olgaForm.schema?.["x-order"] ?? [];
    const stepData = Object.fromEntries(
      fields.map((field) => [field, formValues[field] ?? ""]),
    );
    const saved = await workflow.saveCurrentStep(stepData, true);
    if (saved) setFormData({});
  };

  const handlePrevWorkflowStep = () => {
    void workflow.goBack();
  };

  return (
    <div className="flex h-screen w-screen select-none overflow-hidden bg-imaging">
      {/* ================== ZONE IMAGE ==================
          Fond sombre dans les deux thèmes : convention radiologique, un fond
          clair fausse la perception des niveaux de gris sur une lame. */}
      <div
        id="osd-container"
        className="relative h-full flex-grow overflow-hidden bg-imaging"
        ref={containerRef}
      >
        <div id="openseadragon-viewer" className="absolute inset-0 z-0 bg-imaging" />

        {/* Calque SVG des annotations */}
        <div
          className={`absolute inset-0 z-10 ${currentTool === "move" && !pendingTextPos && movingShapeIndex === null && movingTextIndex === null ? "pointer-events-none" : "cursor-crosshair pointer-events-auto"}`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDoubleClick={handleDoubleClick}
        >
          <svg className="h-full w-full">
            {renderShapesBackground()}
            {renderAiLayer()}
            {renderTextOverlays()}

            {/* Formes en cours de dessin : vert d'accentuation, comme toute
                action en cours dans l'application. */}
            {currentDragShape && currentTool === "rect" && (
              <rect
                x={currentDragShape.x}
                y={currentDragShape.y}
                width={currentDragShape.w}
                height={currentDragShape.h}
                fill="rgba(16, 185, 129, 0.18)"
                stroke="#10b981"
                strokeWidth="2"
              />
            )}
            {currentDragShape && currentTool === "circle" && (
              <circle
                cx={currentDragShape.x}
                cy={currentDragShape.y}
                r={currentDragShape.radius}
                fill="rgba(16, 185, 129, 0.18)"
                stroke="#10b981"
                strokeWidth="2"
              />
            )}
            {currentTool === "polygon" && (
              <polyline
                points={polyPoints.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none"
                stroke="#10b981"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
            )}
          </svg>

          {/* Saisie d'un nouveau texte */}
          {pendingTextPos && (
            <div
              className="wg-overlay-bar pointer-events-auto absolute z-50 flex gap-2 p-2"
              style={{ left: pendingTextPos.x, top: pendingTextPos.y }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <input
                autoFocus
                type="text"
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && confirmText()}
                placeholder="Annotation…"
                className="rounded-md border border-white/15 bg-black/40 px-2 py-1 text-sm text-white outline-none placeholder:text-white/40"
              />
              <button onClick={confirmText} className="wg-overlay-btn" data-active="true">
                Valider
              </button>
            </div>
          )}

          {/* Modification d'un texte existant */}
          {editingShapeIndex !== null &&
            viewerRef.current &&
            (() => {
              const shape = shapes[editingShapeIndex];
              let pt;

              if (shape.type === "text") {
                pt = viewerRef.current.viewport.imageToViewerElementCoordinates(
                  new OpenSeadragon.Point(shape.x, shape.y),
                );
              } else {
                const { cx, cy, minY } = getShapeBounds(shape);
                const offsetX =
                  shape.textOffsetX !== undefined ? shape.textOffsetX : 0;
                const offsetY =
                  shape.textOffsetY !== undefined
                    ? shape.textOffsetY
                    : minY - cy - 0.05;
                pt = viewerRef.current.viewport.imageToViewerElementCoordinates(
                  new OpenSeadragon.Point(cx + offsetX, cy + offsetY),
                );
              }

              return (
                <div
                  className="wg-overlay-bar pointer-events-auto absolute z-50 flex gap-2 p-2"
                  style={{ left: pt.x - 50, top: pt.y - 20 }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <input
                    autoFocus
                    type="text"
                    value={textValue}
                    onChange={(e) => setTextValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && confirmText()}
                    className="rounded-md border border-white/15 bg-black/40 px-2 py-1 text-sm text-white outline-none"
                  />
                  <button onClick={confirmText} className="wg-overlay-btn" data-active="true">
                    Mettre à jour
                  </button>
                </div>
              );
            })()}
        </div>

        {/* ---------- Repère de position, en haut à gauche (planche 05) ----------
            Pas de barre de navigation : l'écran appartient à l'image. Le
            praticien voit toujours QUEL dossier il regarde et comment en
            sortir (le bouton est nommé pour les lecteurs d'écran). */}
        <div className="wg-overlay-bar absolute left-4 top-4 z-20 flex max-w-[360px] items-center gap-3 p-1.5 pr-5">
          <button
            onClick={() => navigate("/dashboard")}
            className="wg-overlay-btn shrink-0 bg-white/10 text-overlay-ink"
            title="Retour à la file"
            aria-label="Retour à la file"
          >
            <ArrowBackIcon fontSize="small" />
          </button>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold leading-tight text-overlay-ink">
              {patientName}
            </div>
            {slides.length > 1 ? (
              /* Plusieurs lames : on choisit celle à afficher (US-046). */
              <div className="flex items-center gap-1 text-[12px] leading-snug text-overlay-muted">
                <span className="wg-id shrink-0">{folderId} ·</span>
                <label htmlFor="slide-picker" className="sr-only">
                  Lame affichée
                </label>
                <select
                  id="slide-picker"
                  value={biopsyId ?? ""}
                  onChange={(event) => switchSlide(Number(event.target.value))}
                  className="min-w-0 max-w-[220px] truncate rounded-md border border-white/15 bg-black/40 px-1.5 py-0.5 text-[12px] text-overlay-ink outline-none focus-visible:ring-2 focus-visible:ring-[#10b981]"
                >
                  {slides.map((slide, index) => (
                    <option key={slide.id} value={slide.id} className="bg-[#0c1117]">
                      {slideOption(slide, index, slides.length)}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="truncate text-[12px] leading-snug text-overlay-muted">
                <span className="wg-id">{folderId}</span>
                {slideLabel ? ` · ${slideLabel}` : ""}
              </div>
            )}
          </div>
        </div>

        {/* ---------- Analyse assistée, en haut à droite, sous la mini-carte ---------- */}
        <div className="pointer-events-none absolute right-4 top-[160px] z-20 flex flex-col items-end gap-2">
          <button
            onClick={() => setShowSidebar(true)}
            data-active="true"
            className="wg-overlay-action pointer-events-auto font-semibold"
            title="Afficher l'analyse IA dans le panneau"
          >
            <FilterCenterFocusIcon fontSize="small" />
            {isActive(aiJob)
              ? `Analyse IA · ${aiJob!.percent} %`
              : explained
                ? `${explained.petite ? "Petite zone" : `Zone ${explained.nom}`} · explication`
                : tumorMap
                  ? namedZones(tumorMap).length === 0
                    ? "Analyse IA · aucune zone"
                    : `Analyse IA · ${namedZones(tumorMap).length} zone${namedZones(tumorMap).length > 1 ? "s" : ""}`
                  : "Analyse IA"}
          </button>
          {aiResult && aiResult.tiles_analysed > 0 && (
            <div
              role="group"
              aria-label="Résultat de l'analyse IA sur la lame"
              className="wg-overlay-bar pointer-events-auto flex items-center gap-0.5 p-1"
            >
              <button
                onClick={() => setAiLayer("carte")}
                aria-pressed={shownLayer === "carte"}
                className={`wg-overlay-seg ${shownLayer === "carte" ? "wg-overlay-seg-on" : ""}`}
              >
                Carte
              </button>
              {outlinesAvailable && (
                <button
                  onClick={() => setAiLayer("contours")}
                  aria-pressed={shownLayer === "contours"}
                  className={`wg-overlay-seg ${shownLayer === "contours" ? "wg-overlay-seg-on" : ""}`}
                >
                  Contours
                </button>
              )}
              <button
                onClick={() => setAiLayer("aucun")}
                aria-pressed={shownLayer === "aucun"}
                className={`wg-overlay-seg ${shownLayer === "aucun" ? "wg-overlay-seg-on" : ""}`}
              >
                Masquer
              </button>
            </div>
          )}
          {!showSidebar && (
            <button
              onClick={() => setShowSidebar(true)}
              className="wg-overlay-action pointer-events-auto"
              title="Afficher le panneau"
            >
              <DescriptionIcon fontSize="small" />
              Compte rendu
            </button>
          )}
        </div>

        {/* ---------- Légende de l'analyse IA, en bas à gauche (planche 05) ----------
            Elle remplace celle des tracés tant que le résultat est affiché. */}
        {aiResult && aiResult.tiles_analysed > 0 && shownLayer !== "aucun" && (tumorMap || shownLayer === "contours") ? (
          <div className="wg-overlay-card pointer-events-none absolute bottom-[88px] left-4 z-20 px-4 py-3">
            {shownLayer === "carte" && tumorMap && (
              <>
                <div className="mb-2 text-center text-[12px] font-semibold text-overlay-ink">
                  Probabilité calibrée de tissu tumoral
                </div>
                <div className="mx-auto h-1.5 w-[236px] rounded-full" style={{ background: TUMOR_GRADIENT }} />
                <div className="mx-auto mt-1.5 flex w-[236px] justify-between text-[11px] text-overlay-muted">
                  <span>0 %</span>
                  <span>{percent(tumorMap.seuils?.depistage ?? 0.5)} dépistage</span>
                  <span>100 %</span>
                </div>
                <label className="pointer-events-auto mx-auto mt-3 flex w-[236px] items-center gap-2 text-[11px] text-overlay-muted">
                  Opacité
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(heatOpacity * 100)}
                    onChange={(e) => setHeatOpacity(Number(e.target.value) / 100)}
                    aria-valuetext={`${Math.round(heatOpacity * 100)} %`}
                    className="flex-1 accent-[var(--wg-accent)]"
                  />
                  <span className="w-9 text-right">{Math.round(heatOpacity * 100)} %</span>
                </label>
              </>
            )}
            <div className="mt-2 flex items-center justify-center gap-4 text-[12px] text-overlay-ink">
              {shownLayer === "carte" && tumorMap && (
                <>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-4 rounded-[3px] border-2 border-danger" /> Suspecte
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-4 rounded-[3px] border-2 border-dashed border-warn" /> À vérifier
                  </span>
                </>
              )}
              {(shownLayer === "contours" || explained) && (
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full border-2 border-white bg-[#7d4e77]" /> Noyaux InstanSeg
                </span>
              )}
            </div>
          </div>
        ) : (
        /* ---------- Légende de collaboration, en bas à gauche ----------
            La couleur d'un tracé indique son auteur : c'est l'information
            centrale d'une plateforme partagée entre médecins. */
        <div className="wg-overlay-card pointer-events-none absolute bottom-[88px] left-4 z-20 px-4 py-3">
          <div className="mb-2 text-center text-[12px] font-semibold text-overlay-ink">
            Auteurs des tracés
          </div>
          <div className="flex items-center gap-4 text-[12px] text-overlay-ink">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]" /> Moi ({currentUser})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" /> Collègues
            </span>
          </div>
          {/* Enregistrement automatique de mes tracés (US-130). */}
          <div aria-live="polite" className="mt-2 text-center text-[11px] text-overlay-muted">
            {!biopsyId
              ? "Tracés non enregistrés : lame inconnue"
              : drawingSave === "saving"
                ? "Enregistrement des tracés…"
                : drawingSave === "saved"
                  ? "Tracés enregistrés"
                  : drawingSave === "error"
                    ? "Échec de l’enregistrement des tracés"
                    : "Vos tracés sont enregistrés automatiquement"}
          </div>
        </div>
        )}

        {/* ---------- Échelle, en bas à droite ---------- */}
        {scaleBar && (
          <div className="pointer-events-none absolute bottom-[96px] right-6 z-20 text-right">
            <div className="text-[13px] font-semibold text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.85)]">
              {scaleBar.label}
            </div>
            <div
              className="ml-auto mt-1 h-[3px] rounded-full bg-white shadow-[0_0_3px_rgba(0,0,0,0.7)]"
              style={{ width: scaleBar.width }}
            />
          </div>
        )}

        {/* ---------- Pilule d'outils, en bas au centre ---------- */}
        <div
          role="toolbar"
          aria-label="Outils de la lame"
          className="wg-overlay-bar absolute bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 p-1.5"
        >
          <button
            onClick={() => setCurrentTool("move")}
            data-active={currentTool === "move"}
            aria-pressed={currentTool === "move"}
            className="wg-overlay-btn"
            title="Déplacer l'image"
            aria-label="Déplacer l'image"
          >
            <PanToolIcon fontSize="small" />
          </button>
          <button onClick={handleZoomIn} className="wg-overlay-btn" title="Zoom avant" aria-label="Zoom avant">
            <ZoomInIcon fontSize="small" />
          </button>
          <button onClick={handleZoomOut} className="wg-overlay-btn" title="Zoom arrière" aria-label="Zoom arrière">
            <ZoomOutIcon fontSize="small" />
          </button>

          <span className="wg-overlay-sep" />

          <button
            onClick={() => setCurrentTool("rect")}
            data-active={currentTool === "rect"}
            aria-pressed={currentTool === "rect"}
            className="wg-overlay-btn"
            title="Tracer un rectangle"
            aria-label="Tracer un rectangle"
          >
            <CropSquareIcon fontSize="small" />
          </button>
          <button
            onClick={() => setCurrentTool("circle")}
            data-active={currentTool === "circle"}
            aria-pressed={currentTool === "circle"}
            className="wg-overlay-btn"
            title="Tracer un cercle"
            aria-label="Tracer un cercle"
          >
            <RadioButtonUncheckedIcon fontSize="small" />
          </button>
          <button
            onClick={() => {
              setCurrentTool("polygon");
              setPolyPoints([]);
            }}
            data-active={currentTool === "polygon"}
            aria-pressed={currentTool === "polygon"}
            className="wg-overlay-btn"
            title="Tracer un polygone"
            aria-label="Tracer un polygone"
          >
            <PolylineIcon fontSize="small" />
          </button>
          <button
            onClick={() => {
              setCurrentTool("text");
              setPendingTextPos(null);
            }}
            data-active={currentTool === "text"}
            aria-pressed={currentTool === "text"}
            className="wg-overlay-btn"
            title="Ajouter un texte"
            aria-label="Ajouter un texte"
          >
            <TextFieldsIcon fontSize="small" />
          </button>
          <button
            onClick={() => setShowTexts(!showTexts)}
            className="wg-overlay-btn"
            title={showTexts ? "Masquer les textes" : "Afficher les textes"}
            aria-label={showTexts ? "Masquer les textes" : "Afficher les textes"}
          >
            {showTexts ? <VisibilityIcon fontSize="small" /> : <VisibilityOffIcon fontSize="small" />}
          </button>

          <span className="wg-overlay-sep" />

          {/* Toujours présents, grisés sans tracé : la pilule ne change pas
              de largeur sous la souris. */}
          <button
            onClick={handleUndo}
            disabled={shapes.length === 0}
            className="wg-overlay-btn"
            title="Annuler le dernier tracé"
            aria-label="Annuler le dernier tracé"
          >
            <UndoIcon fontSize="small" />
          </button>
          <button
            onClick={handleDeleteAll}
            disabled={shapes.length === 0}
            className="wg-overlay-btn hover:text-[#ff9c9c]"
            title="Effacer tous mes tracés"
            aria-label="Effacer tous mes tracés"
          >
            <DeleteForeverIcon fontSize="small" />
          </button>
          <button
            onClick={handleDownloadSnapshot}
            className="wg-overlay-btn"
            title="Capturer la vue courante en image"
            aria-label="Capturer la vue courante en image"
          >
            <CameraAltIcon fontSize="small" />
          </button>
        </div>
      </div>

      {/* ================== PANNEAU LATÉRAL : COMPTE RENDU ==================
          Le panneau suit le thème de l'application (et non l'image) : c'est
          une zone de LECTURE et de SAISIE, pas d'observation. */}
      {showSidebar && (
        <aside className="z-20 flex w-[450px] flex-col border-l border-line bg-surface">
          <div className="relative border-b border-line px-6 py-5 pr-16">
            <button
              type="button"
              onClick={() => (explained ? setExplainedZone(null) : setShowSidebar(false))}
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-ink"
              title={explained ? "Revenir au compte rendu" : "Masquer le panneau"}
              aria-label={explained ? "Revenir au compte rendu" : "Masquer le panneau"}
            >
              <CloseIcon fontSize="small" />
            </button>
            {explained ? (
              <>
                <h2 className="wg-panel-title">{zoneTitle(explained)}</h2>
                <p className="mt-0.5 text-[13px] text-muted">
                  Analyse IA · {patientName} · <span className="wg-id">{folderId}</span>
                </p>
              </>
            ) : (
              <>
                <h2 className="wg-panel-title">Compte rendu</h2>
                <p className="mt-0.5 text-[13px] text-muted">
                  Anatomopathologie · {patientName} · <span className="wg-id">{folderId}</span>
                </p>
              </>
            )}
          </div>

          {/* ---------- Explication d'une zone (planche 14) ---------- */}
          {explained && tumorMap && (
            <>
              <div className="wg-scroll flex-1 overflow-y-auto px-6 py-5">
                <ZoneExplanation zone={explained} map={tumorMap} />
                {zoneMessage && (
                  <p className="wg-note mt-4" aria-live="polite">
                    {zoneMessage}
                  </p>
                )}
              </div>
              <div className="flex gap-2 border-t border-line px-6 py-4">
                <button
                  onClick={() => void reviewZone(explained, "faux_positif")}
                  disabled={zoneBusy}
                  className="wg-btn wg-btn-secondary wg-btn-lg"
                >
                  {explained.avis?.valeur === "faux_positif" ? "Rétablir" : "Faux positif"}
                </button>
                <button
                  onClick={() => void reviewZone(explained, "retenue")}
                  disabled={zoneBusy}
                  className="wg-btn wg-btn-primary wg-btn-lg flex-1"
                >
                  Ajouter au compte rendu <ArrowForwardIcon fontSize="small" />
                </button>
              </div>
            </>
          )}

          {/* ---------- Compte rendu du dossier : workflow OLGA ---------- */}
          {!explained && (
          <>
          <div className="wg-scroll flex-1 overflow-y-auto px-6 py-5">
            {/* Avancement du dossier, tel que le serveur le connaît */}
            {workflow.state && (
              <WorkflowStepper
                state={workflow.state}
                onSelect={workflow.goToStep}
                disabled={workflow.status === "saving"}
              />
            )}

            <AnalysisCard
              job={aiJob}
              busy={analysis.busy}
              error={analysis.error}
              disabled={!patientId || !biopsyId}
              mine={Boolean(aiJob && profile && aiJob.created_by_id === profile.id)}
              onStart={startAnalysis}
              onCancel={() => void analysis.cancel()}
              onFocusZone={(zone) => {
                setAiLayer("carte");
                focusRegion(zone.bbox);
              }}
              onExplainZone={explainZone}
            />

            <ZonesCard
              patientId={patientId}
              folderId={folderId}
              biopsyId={biopsyId}
              selection={selection}
              me={profile ? { id: profile.id, displayName: profile.displayName } : null}
              onOpen={openZone}
            />

            {workflow.error && (
              <div className="wg-note wg-note-danger mb-4">
                <p className="flex-1">{workflow.error}</p>
                <button
                  type="button"
                  onClick={workflow.clearError}
                  className="shrink-0 font-semibold"
                  aria-label="Masquer le message"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Dossier validé : information, et non écran bloquant. Le
                formulaire de l'étape courante reste modifiable. */}
            {isWorkflowFinished && (
              <div className="wg-note wg-note-accent mb-4">
                <CheckCircleIcon sx={{ fontSize: 16 }} />
                <p className="flex-1">
                  Les quatre étapes sont validées. Vous pouvez encore corriger
                  une étape en la sélectionnant ci-dessus.
                </p>
              </div>
            )}

            <OlgaFormPanel
              {...olgaForm}
              values={formValues}
              onChange={handleFieldChange}
              disabled={workflow.status === "saving"}
            />
          </div>

          {/* ---------- Actions du panneau ---------- */}
          <div className="flex gap-2 border-t border-line px-6 py-4">
            {workflow.canGoBack && (
              <button
                onClick={handlePrevWorkflowStep}
                disabled={workflow.status === "saving"}
                className="wg-btn wg-btn-secondary wg-btn-lg"
              >
                Retour
              </button>
            )}

            <button
              onClick={handleNextWorkflowStep}
              disabled={workflow.status === "saving" || !olgaForm.schema}
              className="wg-btn wg-btn-primary wg-btn-lg flex-1"
            >
              {workflow.status === "saving"
                ? "Enregistrement…"
                : currentStep + 1 < STEP_COUNT
                  ? `Valider l'étape ${currentStep + 1} sur ${STEP_COUNT}`
                  : `Valider l'étape ${STEP_COUNT} sur ${STEP_COUNT}`}
            </button>
          </div>
          </>
          )}
        </aside>
      )}
    </div>
  );
}
