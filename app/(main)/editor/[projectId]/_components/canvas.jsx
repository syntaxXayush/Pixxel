import { useCanvas } from "@/context/context";
import { api } from "@/convex/_generated/api";
import { useConvexMutation } from "@/hooks/use-convex-query";
import { Canvas, FabricImage } from "fabric";
import React, { useEffect, useRef, useState } from "react";

function CanvasEditor({ project }) {
  const canvasRef = useRef();
  const containerRef = useRef();
  const { canvasEditor, setCanvasEditor, activeTool, onToolChange } = useCanvas();
  const [isLoading, setIsLoading] = useState(true);
  const [isInitializing, setIsInitializing] = useState(false);

  const { mutate: updateProject } = useConvexMutation(api.projects.updateProject);

  const calculateViewportScale = () => {
    if (!containerRef.current || !project) return 1;
    const container = containerRef.current;
    const containerWidth = container.clientWidth - 40;
    const containerHeight = container.clientHeight - 40;
    const scaleX = containerWidth / project.width;
    const scaleY = containerHeight / project.height;
    return Math.min(scaleX, scaleY, 1);
  };

  useEffect(() => {
    if (!canvasRef.current || !project) return;

    let localCanvas;

    const initializeCanvas = async () => {
      if (isInitializing) return;

      setIsInitializing(true);
      setIsLoading(true);

      if (canvasRef.current.fabric) {
        try {
          canvasRef.current.fabric.dispose();
        } catch (e) {
          console.warn("Error disposing canvas:", e);
        }
        canvasRef.current.fabric = null;
      }

      const viewportScale = calculateViewportScale();

      try {
        const canvas = new Canvas(canvasRef.current, {
          width: project.width,
          height: project.height,
          backgroundColor: "#000000",
          preserveObjectStacking: true,
          controlsAboveOverlay: true,
          selection: true,
          hoverCursor: "move",
          moveCursor: "move",
          defaultCursor: "default",
          allowTouchScrolling: false,
          renderOnAddRemove: true,
          skipTargetFind: false,
        });

        canvasRef.current.fabric = canvas;

        const canvasEl = canvasRef.current;
        const newWidth = project.width * viewportScale;
        const newHeight = project.height * viewportScale;

        canvasEl.width = newWidth;
        canvasEl.height = newHeight;
        canvasEl.style.width = newWidth + "px";
        canvasEl.style.height = newHeight + "px";

        canvas.setZoom(viewportScale);

        if (project.currentImageUrl || project.originalImageUrl) {
          try {
            const imageUrl = project.currentImageUrl || project.originalImageUrl;
            const fabricImage = await FabricImage.fromURL(imageUrl, {
              crossOrigin: "anonymous",
            });

            const imgAspectRatio = fabricImage.width / fabricImage.height;
            const canvasAspectRatio = project.width / project.height;
            let scaleX, scaleY;

            if (imgAspectRatio > canvasAspectRatio) {
              scaleX = project.width / fabricImage.width;
              scaleY = scaleX;
            } else {
              scaleY = project.height / fabricImage.height;
              scaleX = scaleY;
            }

            fabricImage.set({
              left: project.width / 2,
              top: project.height / 2,
              originX: "center",
              originY: "center",
              scaleX,
              scaleY,
              selectable: true,
              evented: true,
            });

            canvas.add(fabricImage);
            canvas.centerObject(fabricImage);
          } catch (error) {
            console.error("Error loading project image:", error);
          }
        }

        canvas.requestRenderAll();
        setCanvasEditor(canvas);
      } catch (err) {
        console.error("Failed to create canvas:", err);
      }

      setIsLoading(false);
      setIsInitializing(false);
    };

    initializeCanvas();

    return () => {
      if (canvasRef.current?.fabric) {
        try {
          canvasRef.current.fabric.dispose();
        } catch (e) {
          console.warn("Error disposing canvas on unmount:", e);
        }
        canvasRef.current.fabric = null;
      }
      setCanvasEditor(null);
    };
  }, [project]);

  const saveCanvasState = async () => {
    if (!canvasEditor || !project) return;
    try {
      const canvasJSON = canvasEditor.toJSON();
      await updateProject({
        projectId: project._id,
        canvasState: canvasJSON,
      });
    } catch (error) {
      console.error("Error saving canvas state:", error);
    }
  };

  useEffect(() => {
    if (!canvasEditor) return;
    let saveTimeout;

    const handleCanvasChange = () => {
      clearTimeout(saveTimeout);
      saveTimeout = setTimeout(() => {
        saveCanvasState();
      }, 2000);
    };

    canvasEditor.on("object:modified", handleCanvasChange);
    canvasEditor.on("object:added", handleCanvasChange);
    canvasEditor.on("object:removed", handleCanvasChange);

    return () => {
      clearTimeout(saveTimeout);
      canvasEditor.off("object:modified", handleCanvasChange);
      canvasEditor.off("object:added", handleCanvasChange);
      canvasEditor.off("object:removed", handleCanvasChange);
    };
  }, [canvasEditor]);

  useEffect(() => {
    if (!canvasEditor) return;
    switch (activeTool) {
      case "crop":
        canvasEditor.defaultCursor = "crosshair";
        canvasEditor.hoverCursor = "crosshair";
        break;
      default:
        canvasEditor.defaultCursor = "default";
        canvasEditor.hoverCursor = "move";
    }
  }, [canvasEditor, activeTool]);

  useEffect(() => {
    const handleResize = () => {
      if (!canvasEditor || !project) return;
      setTimeout(() => {
        try {
          if (
            typeof canvasEditor.setZoom === "function" &&
            typeof canvasEditor.requestRenderAll === "function" &&
            canvasEditor.upperCanvasEl
          ) {
            const newScale = calculateViewportScale();
            const newWidth = project.width * newScale;
            const newHeight = project.height * newScale;

            if (canvasEditor.upperCanvasEl && canvasEditor.lowerCanvasEl) {
              canvasEditor.upperCanvasEl.width = newWidth;
              canvasEditor.upperCanvasEl.height = newHeight;
              canvasEditor.upperCanvasEl.style.width = newWidth + "px";
              canvasEditor.upperCanvasEl.style.height = newHeight + "px";

              canvasEditor.lowerCanvasEl.width = newWidth;
              canvasEditor.lowerCanvasEl.height = newHeight;
              canvasEditor.lowerCanvasEl.style.width = newWidth + "px";
              canvasEditor.lowerCanvasEl.style.height = newHeight + "px";
            }

            canvasEditor.setZoom(newScale);
            canvasEditor.requestRenderAll();
          }
        } catch (error) {
          console.error("Error handling resize:", error);
        }
      }, 50);
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [canvasEditor, project]);

  useEffect(() => {
    if (!canvasEditor || !onToolChange) return;
    const handleSelection = (e) => {
      const selectedObject = e.selected?.[0];
      if (selectedObject && selectedObject.type === "i-text") {
        onToolChange("text");
      }
    };
    canvasEditor.on("selection:created", handleSelection);
    canvasEditor.on("selection:updated", handleSelection);
    return () => {
      canvasEditor.off("selection:created", handleSelection);
      canvasEditor.off("selection:updated", handleSelection);
    };
  }, [canvasEditor, onToolChange]);

  return (
    <div
      ref={containerRef}
      className="relative flex items-center justify-center bg-black w-full h-full overflow-hidden"
    >
      <div
        className="absolute inset-0 opacity-10 pointer-events-none"
        style={{
          backgroundImage: `
            linear-gradient(45deg, #64748b 25%, transparent 25%),
            linear-gradient(-45deg, #64748b 25%, transparent 25%),
            linear-gradient(45deg, transparent 75%, #64748b 75%),
            linear-gradient(-45deg, transparent 75%, #64748b 75%)`,
          backgroundSize: "20px 20px",
          backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0px",
        }}
      />

      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-800/80 z-10">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-cyan-400"></div>
            <p className="text-white/70 text-sm">Loading canvas...</p>
          </div>
        </div>
      )}

      <div className="px-5">
        <canvas id="canvas" className="border" ref={canvasRef} />
      </div>
    </div>
  );
}

export default CanvasEditor;