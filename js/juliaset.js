/**
 * Main p5 sketch
 */
let mainSketch = new p5((sketch) => {

  /*_______________________________________
  |   General variables
  */

  /** Maximum number of iterations of the whole sets: a deeper view needs more.
   * @type {number} */
  let maxIteration = 80;

  /**
   * What each plot shows: the center (precise, see precise.js) and the zoom.
   * When an area of the Julia set is selected, the first plot shows it.
   */
  const wholeView = () => ({ x: 0n, y: 0n, zoom: 1 });
  let mandelbrotView = wholeView();
  let views = [mandelbrotView, wholeView()];

  /** Point c of the Julia set (precise). */
  let juliaPoint;

  /** Array of origins for the mandelbrot and julia sets plots.
   * @type {Array<{x: number, y: number}>} */
  let origins = [];

  /** Array of bounds (north, east, south, west) for the plots.
   * @type {Array<{north: number, east: number, south: number, west: number}>} */
  let bounds = [];

  /** Size of the plots.
   * @type {number} */
  let plotSize;

  /** Number of pixels per Cartesian unit.
   * @type {number} */
  let pixelsPerUnit;

  /** Number of Cartesian units per pixel.
   * @type {number} */
  let unitsPerPixel;

  // Rendering

  /** True if color mode is active, false otherwise */
  let isColorModeActive = false;

  /*_______________________________________
  |   Resizing variables
  */

  let resizeTimeout;

  /** Number of milliseconds to wait after resizing.
   * @type {number} */
  const waitTime = 100;

  /*_______________________________________
  |   HTML elements variables
  */

  /** Loaders. */
  let plotLoaders;

  /** Plot containers.
   * @type {Array} */
  let plotContainers;

  /** Mandelbrot and Julia Cartesian coordinates.
   * @type {Array} */
  let coordinates;

  /** Selected coordinates.
   * @type {Array} */
  let selectedCoordinates = [];

  /** Point highlight. */
  let pointHighlight;
  const pointHighlightRadius = 7;

  /** Selection rectangles, one for each plot. In the Julia set it stays where the selected area is. */
  let selectionRectangles;

  /** Mandelbrot info container */
  let mandelbrotInfo;

  /** Options panel. */
  let optionsPanel;

  /*_______________________________________
  |   Selections variables
  */

  /** Last selected points in Cartesian coordinates (precise).
    * @type {Array} */
  let selectedPoints = [];

  /** Points drawn on the Mandelbrot set. */
  let drawnPoints = [];

  /** Paths drawn on the plots, in path mode: z and c of each. */
  let paths = [null, null];

  /** Selection starting point. */
  let startPoint;

  /** True if user is selecting an area, false otherwise */
  let isSelectingArea = false;

  /** True if user has selected an area, false otherwise. */
  let isAreaSelected = false;

  /** The area being selected, and the plot where it is. */
  let selectionView;
  let selectionPlot = 1;

  /** The selected areas, one inside the other: the first plot shows the last one. */
  let areas = [];

  /** True if the plots can be zoomed and moved without an end, false otherwise. */
  let isZoomActive = false;

  /** True if the user is moving a zoomed plot, false otherwise. */
  let hasMoved = false;

  /** True if the user has moved enough to select something, false otherwise. */
  let hasDragged = false;

  /*_______________________________________
    |   Path mode
    */

  /** True if math mode is active, false otherwise */
  let isPathModeActive = false;

  /*_______________________________________
      |   Max iteration input
      */

  let maxIterationInputBox;

  let iterationWarning;

  /*_______________________________________
  |   On open and resize
  */

  /**
   * Overwrites p5 function.
   * Gets called on load.
   */
  sketch.setup = function () {

    // Creates canvas
    sketch.createCanvas(sketch.windowWidth, sketch.windowHeight);

    // Disables the render loop.
    sketch.noLoop();

    // Sets the color mode to HSB (Hue, Saturation, Brightness).
    sketch.colorMode(sketch.HSB, 100);

    // Sets the plots positions.
    updateGeometry();

    // Gets the HTML elements and updates them.
    configHtmlElements();
    updateHtmlElements();

    // Draws the Mandelbrot set.
    renderer.onchange = paintPlot;
    renderer.onwait = showLoader;
    redraw();
  }

  /**
   * Overwrites p5 function.
   * Gets called when the window is resized.
   */
  sketch.windowResized = function () {

    /*_____________________________
    |   On resize
    */

    // Creates the canvas
    sketch.resizeCanvas(sketch.windowWidth, sketch.windowHeight);

    // Updates the plots positions
    updateGeometry();

    // Clears the canvas
    sketch.clear();

    // Updates the HTML elements (plot containers and options panel)
    updateHtmlElements();

    // Displays the loaders while waiting
    plotLoaders.forEach((loader, i) => showLoader(i, true));

    // Hides what is over the plots
    pointHighlight.style('visibility', 'hidden');
    selectionRectangles.forEach(rectangle => rectangle.style('visibility', 'hidden'));

    /*_____________________________
    |   After wait time elapsed
    */

    // Waits before drawing
    clearTimeout(resizeTimeout);
    resizeTimeout = setTimeout(() => {
      plotLoaders.forEach((loader, i) => showLoader(i, false));
      redraw();
    }, waitTime);
  }

  /**
   * Shows or hides the loader of a plot.
   */
  function showLoader(i, isVisible) {
    plotLoaders[i].style.visibility = isVisible ? "visible" : "hidden";
    plotLoaders[i].style.animationPlayState = isVisible ? "running" : "paused";
  }

  /**
   * Draws everything there is again.
   */
  function redraw() {
    drawPlot(0);
    drawPlot(1);
  }

  /**
   * Updates the position and size of plots.
   */
  function updateGeometry() {

    // Stores canvas width and height
    const width = sketch.width;
    const height = 0.9 * sketch.height;

    /** True if the canvas is horizontal, false otherwise. */
    const isHorizontal = height < width;

    /**
     * If the canvas is horizontal, the plots will be displayed side by side,
     * if not, the plots will be displayed one above the other.
     * A margin is established and then plots are centered accordingly.
     * A space is left below the plots for the options panel.
     */

    const marginFactor = 0.05;
    const offsetFactor = 0.25 * (1 + marginFactor);

    origins = isHorizontal ? [
      { x: Math.round(width * offsetFactor), y: Math.round(height * 0.5) },
      { x: Math.round(width * (1 - offsetFactor)), y: Math.round(height * 0.5) }
    ] : [
      { x: Math.round(width * 0.5), y: Math.round(height * (1 - offsetFactor)) },
      { x: Math.round(width * 0.5), y: Math.round(height * offsetFactor) }
    ];

    pixelsPerUnit = Math.round(0.5 * (0.5 - marginFactor) * Math.min(
      isHorizontal ? height : width,
      isHorizontal ? origins[1].x - origins[0].x : origins[0].y - origins[1].y,
    ));

    unitsPerPixel = 1 / pixelsPerUnit;

    origins.forEach((currentOrigin, currentIndex) => {
      bounds[currentIndex] = {
        north: currentOrigin.y - pixelsPerUnit * 2,
        east: currentOrigin.x + pixelsPerUnit * 2,
        south: currentOrigin.y + pixelsPerUnit * 2,
        west: currentOrigin.x - pixelsPerUnit * 2
      };
    });

    // Sets the plot size to 4 Cartesian unit.
    plotSize = pixelsPerUnit * 4;

    renderer.resize(0, plotSize);
    renderer.resize(1, plotSize);
  }

  /**
   * Updates the HTML elements with correct positions and sizes.
   */
  function updateHtmlElements() {

    // Plot containers
    plotContainers.forEach((c, i) => {
      c.position(bounds[i].west - 1, bounds[i].north - 1);
      c.size(plotSize - 1, plotSize - 1);
    });

    // Options panel
    optionsPanel.position(
      1 + bounds[0].west,
      bounds[0].south + 0.12 * (sketch.height - bounds[0].south)
    );
    optionsPanel.size(
      bounds[1].east - bounds[0].west,
      0.8 * (sketch.height - bounds[0].south)
    );

  }

  /*_______________________________________
  | HTML elements interactions
  */

  /**
   * Gets the necessary HTML elements and sets listeners.
   * For internal use only.
   */
  function configHtmlElements() {

    /*_____________________________
    |   HTML elements
    */

    // Loaders
    plotLoaders = [
      document.getElementById("mandelbrot-loader"),
      document.getElementById("julia-loader")
    ];

    // Plot containers
    plotContainers = [
      sketch.select('#mandelbrot'),
      sketch.select('#julia')
    ];

    // Mandelbrot and Julia Cartesian coordinates
    coordinates = [
      document.getElementById("mandelbrot-coordinates"),
      document.getElementById("julia-coordinates")
    ]

    // Selected coordinates
    selectedCoordinates = document.getElementsByClassName("selected coordinates");
    [...selectedCoordinates].forEach((e, i) => {
      e.style.opacity = 1 - i / selectedCoordinates.length;
    });

    // Point highlight
    pointHighlight = sketch.select('#point-highlight');
    pointHighlight.size(pointHighlightRadius * 2, pointHighlightRadius * 2);

    // Selection rectangles
    selectionRectangles = [sketch.select("#area-selection"), sketch.select("#selection")];

    // Mandelbrot info container
    mandelbrotInfo = document.getElementById("mandelbrot-info");

    // Options panel
    optionsPanel = sketch.select('#options');

    // Max iteration input box
    maxIterationInputBox = document.getElementById("max-iteration-box")

    // Iteration warning
    iterationWarning = sketch.select("#iteration-warning");
    iterationWarning.style('visibility', 'hidden');

    /*_____________________________
    |   Listeners
    */

    // Toggle path mode
    document.getElementById("toggle-path").onclick = () => {
      isPathModeActive = !isPathModeActive;
      document.getElementById("toggle-path").setAttribute("aria-pressed", isPathModeActive);

      // Deselect an eventually selected area
      if (isAreaSelected) {
        deselect();
      }

      // When path mode is deactivated, the paths go away
      if (!isPathModeActive) {
        paths = [null, null];
        paintPlot(0);
        paintPlot(1);
      }
    }

    // Toggle the color visibility
    document.getElementById("toggle-color").onclick = () => {
      isColorModeActive = !isColorModeActive;
      document.getElementById("toggle-color").setAttribute("aria-pressed", isColorModeActive);

      renderer.setColors(isColorModeActive);
    }

    // Toggle the infinite zoom
    document.getElementById("toggle-zoom").onclick = () => {
      isZoomActive = !isZoomActive;
      document.getElementById("toggle-zoom").setAttribute("aria-pressed", isZoomActive);

      // Without it, both plots go back to the whole sets
      if (!isZoomActive) {
        if (isAreaSelected) {
          deselect();
        }
        Object.assign(mandelbrotView, wholeView());
        views = [mandelbrotView, wholeView()];
        redraw();
      }
    }

    // The theme changes the colors of the plots
    window.addEventListener("themechange", () => renderer.setColors(isColorModeActive));

    // Executes when the input box changes
    maxIterationInputBox.onchange = () => {

      // Sets the new max iteration value
      let newMaxIteration = parseInt(
        maxIterationInputBox.value > 1 ? maxIterationInputBox.value : 1
      );
      maxIterationInputBox.value = newMaxIteration;
      maxIteration = newMaxIteration;

      redraw();
    }

    // Executes while the value changes
    maxIterationInputBox.oninput = () => {

      // If the max iteration value is too high, a warning is displayed
      if (maxIterationInputBox.value > 150) {
        iterationWarning.style('visibility', 'visible');
      } else {
        iterationWarning.style('visibility', 'hidden');
      }
    }

    // Clears old points when the designated button is pressed
    document.getElementById("clear-points").onclick = () => {
      drawnPoints = selectedPoints.slice(0, 1);
      paintPlot(0);
    }

    // Plot containers shared listeners for coordinates
    plotContainers.forEach((container, i) => {

      // Displays the coordinates of the cursor when hovering over the corresponding plot container
      container.mouseMoved(() => {

        // Gets the mouse position and converts it to Cartesian coordinates
        const c = { x: sketch.mouseX, y: sketch.mouseY };
        const p = toPlane(i, c);

        // Edits the displayed coordinates of the cursor
        coordinates[i].innerHTML = coordinatesToString(p, views[i].zoom);
      });

      // Hides the coordinates of the cursor when the mouse pointer leaves the plot container
      container.mouseOut(() => {
        coordinates[i].innerHTML = "";
      });

      addZoom(container.elt, i);
    });

    // Executes when the mouse is clicked in the Mandelbrot container
    plotContainers[0].mouseClicked(() => {

      // Executes only if an area is not selected, and it is not the end of a movement
      if (!isAreaSelected && !hasMoved) {

        // Gets the mouse position
        const c = { x: sketch.mouseX, y: sketch.mouseY };

        // Adds the selected points at the beginning of the selected points array
        const point = toPlane(0, c);
        selectedPoints.unshift(point);
        drawnPoints.push(point);

        // Stores the path on the Mandelbrot set, if path mode is active
        paths = [isPathModeActive ? { z: { x: 0n, y: 0n }, c: point } : null, null];

        // Plays the point highlight animation
        pointHighlight.style('webkitAnimation', 'none');
        setTimeout(function () {
          pointHighlight.style('webkitAnimation', '');
        }, 10);

        // Keeps the selected points array the correct length
        selectedPoints = selectedPoints.slice(0, selectedCoordinates.length);

        // Updates the displayed coordinates of the selected points
        selectedPoints.forEach((p, i) => {
          selectedCoordinates[i].innerHTML = coordinatesToString(p, views[0].zoom);
        })

        // Draws the point, and the whole Julia set
        paintPlot(0);
        juliaPoint = point;
        views[1] = wholeView();
        drawPlot(1);
      }
    });

  }

  /**
   * Overwrites the p5 function.
   * Gets called when the touch starts.
   */
  sketch.touchStarted = function (e) {
    // The buttons are over the plots
    if (e && e.target.closest && e.target.closest("button")) {
      return;
    }

    // Saves the starting point of the selection
    startPoint = { x: sketch.mouseX, y: sketch.mouseY };

    // Executes when the mouse is pressed in the Julia set container
    if (isInside(1, startPoint)) {
      startSelection();
    } else if (isInside(0, startPoint) && isAreaSelected && !isZoomActive) {
      // In the selected area a smaller one can be selected, and so on
      selectionPlot = 0;
      isSelectingArea = true;
      hasDragged = false;
    }
  }

  /**
   * Overwrites p5 function.
   * Gets called when a mouse button is released.
   */
  sketch.mouseReleased = function () {

    // Executes only if the selection is ongoing and a point was selected
    if (isSelectingArea && typeof selectedPoints[0] !== 'undefined') {
      if (hasDragged) {
        // Sets selecting to false, selected to true
        isSelectingArea = false;
        isAreaSelected = true;
        areas = [...(selectionPlot == 0 ? areas : []), selectionView];

        // Draws the area in the other plot
        showArea();
      } else if (selectionPlot == 0) {
        // A single click in the area goes back to the one before. It does not select a point
        hasMoved = true;
        isSelectingArea = false;
        areas.pop();
        areas.length > 0 ? showArea() : deselect();
      } else {
        // A single click deselects
        deselect();
      }
    }

    isSelectingArea = false;
  }

  /**
   * Overwrites p5 function.
   * Gets called when a touch point is moved.
   * Acts like mouseDragged().
   */
  sketch.touchMoved = function () {

    // Executes only if selection process is ongoing and a point was selected
    if (isSelectingArea && typeof selectedPoints[0] !== 'undefined') {

      // Gets the mouse position
      const c = { x: sketch.mouseX, y: sketch.mouseY };

      // Calculates the size of the selection
      const selectionSize = Math.round(Math.max(
        Math.abs(c.x - startPoint.x),
        Math.abs(c.y - startPoint.y)
      ));

      // Calculates the NW corner of the selection
      const anchorPoint = {
        x: (c.x > startPoint.x ? startPoint.x : startPoint.x - selectionSize),
        y: (c.y > startPoint.y ? startPoint.y : startPoint.y - selectionSize)
      };

      // Executes only if the selection square is inside the Julia container
      if (
        selectionSize > 3 &&
        isInside(selectionPlot, anchorPoint) &&
        isInside(selectionPlot, { x: anchorPoint.x + selectionSize, y: anchorPoint.y + selectionSize })
      ) {
        hasDragged = true;

        // Converts the selection to Cartesian
        selectionView = {
          ...toPlane(selectionPlot, { x: anchorPoint.x + selectionSize / 2, y: anchorPoint.y + selectionSize / 2 }),
          zoom: Math.min(precise.MAX_ZOOM, views[selectionPlot].zoom * plotSize / selectionSize)
        };

        // Sets the selection rectangle position and size
        const rectangle = selectionRectangles[selectionPlot];
        rectangle.position(
          anchorPoint.x - bounds[selectionPlot].west,
          anchorPoint.y - bounds[selectionPlot].north
        );
        rectangle.size(selectionSize, selectionSize);
        rectangle.style('visibility', 'visible');
      }
    }
  }

  function startSelection() {

    // Executes if math mode is active, no selection is ongoing and a point is selected
    if (isPathModeActive && !isSelectingArea && typeof selectedPoints[0] !== 'undefined') {

      // Stores the path of the point on the Julia set
      paths[1] = { z: toPlane(1, startPoint), c: juliaPoint };
      paintPlot(1);
    }

    // Executes if path mode is not active: a zoomed plot is moved instead, and two fingers zoom
    if (!isPathModeActive && views[1].zoom === 1 && !hasMoved) {

      // Sets selected to false, selecting to true
      selectionPlot = 1;
      isSelectingArea = true;
      isAreaSelected = false;
      hasDragged = false;
    }
  }

  /**
   * Deselect selected area
   */
  function deselect() {

    // Sets both selecting and selected to false
    isSelectingArea = false;
    isAreaSelected = false;
    areas = [];

    // Shows the Mandelbrot set again, as it was
    views[0] = mandelbrotView;
    plotContainers[0].style('border-color', 'var(--line)');
    plotContainers[0].style('border-width', '1px');
    mandelbrotInfo.style.visibility = "visible";
    drawPlot(0);

    // Hides the selection squares
    selectionRectangles.forEach(rectangle => rectangle.style('visibility', 'hidden'));
  }

  /*_______________________________________
  | Geometry options
  */

  /**
   * Checks if a point is inside a plot plot container.
   * @param   {number}                   i Index of the plot container (0 for Mandelbrot, 1 for Julia).
   * @param   {{ x: number, y: number }} c Point to be checked.
   * @returns {boolean}                    True if inside the i-plot container, false otherwise.
   */
  function isInside(i, c) {
    return ((c.x - bounds[i].east) * (c.x - bounds[i].west) < 0
      && (c.y - bounds[i].north) * (c.y - bounds[i].south) < 0);
  }

  /**
   * Converts a point of the screen to Cartesian coordinates.
   * @param {number}                  i Index of the plot container.
   * @param {{ x: number, y: number}} c Point in screen coordinates.
   * @returns {{ x: bigint, y: bigint}} Point in Cartesian coordinates (precise).
   */
  function toPlane(i, c) {
    const { x, y, zoom } = views[i];
    return {
      x: x + precise.from((c.x - origins[i].x) * unitsPerPixel / zoom),
      y: y + precise.from((origins[i].y - c.y) * unitsPerPixel / zoom)
    };
  }

  /**
   * Converts a point to the screen coordinates system.
   * @param {number}                  i Index of the plot container.
   * @param {{ x: bigint, y: bigint}} p Point in Cartesian coordinates (precise).
   * @returns {{ x: number, y: number}} Point in screen coordinates.
   */
  function toScreen(i, p) {
    const { x, y, zoom } = views[i];
    return {
      x: origins[i].x + precise.toNumber(p.x - x) * pixelsPerUnit * zoom,
      y: origins[i].y - precise.toNumber(p.y - y) * pixelsPerUnit * zoom
    };
  }

  /*_______________________________________
  | Zoom
  */

  /**
   * Zooms a plot in or out, around a point that stays where it is.
   * @param {number}                  i      Index of the plot container.
   * @param {{ x: number, y: number}} c      Point in screen coordinates.
   * @param {number}                  factor More than 1 to get closer.
   */
  function zoomAt(i, c, factor) {
    // There is no Julia set yet
    if (i == 1 && !juliaPoint) return;

    // The selected area belongs to the whole set
    if (i == 1 && isAreaSelected) deselect();

    const fixed = toPlane(i, c);
    const zoom = Math.min(precise.MAX_ZOOM, Math.max(1, views[i].zoom * factor));
    const scale = unitsPerPixel / zoom;
    setView(i, {
      x: fixed.x - precise.from((c.x - origins[i].x) * scale),
      y: fixed.y - precise.from((origins[i].y - c.y) * scale),
      zoom: zoom
    });
  }

  /**
   * Changes what a plot shows, never outside of the whole set.
   */
  function setView(i, view) {
    const most = precise.from(2 - 2 / view.zoom);
    const inside = (value) => value > most ? most : (value < -most ? -most : value);
    Object.assign(views[i], { x: inside(view.x), y: inside(view.y), zoom: view.zoom });

    // Once for every frame, even if the wheel is faster
    if (!waitingPlots.has(i)) {
      waitingPlots.add(i);
      requestAnimationFrame(() => {
        waitingPlots.delete(i);
        drawPlot(i);
      });
    }
  }

  const waitingPlots = new Set();

  /**
   * Wheel, pinch, drag and button to zoom and move a plot.
   */
  function addZoom(container, i) {
    /** Fingers (or mouse) on the plot. */
    const pointers = new Map();
    let start;

    const position = (e) => {
      const canvas = document.querySelector("#canvas canvas").getBoundingClientRect();
      return { x: e.clientX - canvas.left, y: e.clientY - canvas.top };
    }
    const middle = () => {
      const [a, b = a] = pointers.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
    }

    container.addEventListener("wheel", (e) => {
      if (!isZoomActive) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode ? 30 : 1) * (e.ctrlKey ? .01 : .0025);
      zoomAt(i, position(e), Math.exp(-Math.max(-.5, Math.min(.5, delta))));
    }, { passive: false });

    container.addEventListener("pointerdown", (e) => {
      if (e.button != 0 || e.target.closest("button")) return;
      if (!isZoomActive) {
        hasMoved = false;
        return;
      }
      pointers.set(e.pointerId, position(e));
      if (pointers.size == 1) {
        start = position(e);
        hasMoved = false;
      } else {
        // Two fingers never select
        hasMoved = true;
        if (i == 1 && isSelectingArea) {
          deselect();
        }
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      const before = middle();
      pointers.set(e.pointerId, position(e));
      const now = middle();

      if (pointers.size == 1) {
        // A small movement is still a click
        if (views[i].zoom === 1 || (!hasMoved && Math.hypot(now.x - start.x, now.y - start.y) < 4)) return;
        if (!hasMoved) Object.assign(before, start);
        hasMoved = true;
      }

      // What was under the fingers stays there
      const under = toPlane(i, before);
      const screen = toScreen(i, under);
      const scale = unitsPerPixel / views[i].zoom;
      setView(i, {
        x: views[i].x + precise.from((screen.x - now.x) * scale),
        y: views[i].y + precise.from((now.y - screen.y) * scale),
        zoom: views[i].zoom
      });
      if (pointers.size > 1 && before.distance > 0) {
        zoomAt(i, now, now.distance / before.distance);
      }
    });

    const release = (e) => pointers.delete(e.pointerId);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);

    // Back to the whole set
    container.querySelector(".zoom").onclick = (e) => {
      e.stopPropagation();
      if (i == 0 && isAreaSelected) {
        deselect();
      } else {
        setView(i, wholeView());
      }
    }
  }

  /*_______________________________________
  | Graphics
  */

  /**
   * Converts a point (a,b) into a string with complex number notation a + bi.
   * @param   {{ x: bigint, y: bigint }} p    Point to be displayed (precise).
   * @param   {number}                   zoom The deeper the view, the more the digits.
   * @returns {String}                        String with format a + bi.
   */
  function coordinatesToString(p, zoom) {
    const digits = Math.min(10, 2 + Math.floor(Math.log10(zoom)));
    const [x, y] = [precise.toNumber(p.x), precise.toNumber(p.y)];
    return (x >= 0 ? "+" : "") + x.toFixed(digits) + (y >= 0 ? "+" : "") + y.toFixed(digits) + "i";
  }

  /**
   * Shows the selected area in the first plot.
   */
  function showArea() {
    views[0] = { ...areas[areas.length - 1] };
    selectionRectangles[0].style('visibility', 'hidden');

    // Hides the point highlight and the coordinates history, except the last
    mandelbrotInfo.style.visibility = "hidden";
    selectedCoordinates[0].style.visibility = "visible";

    // Makes the container border red
    plotContainers[0].style('border-color', 'var(--accent)');
    plotContainers[0].style('border-width', '2px');

    drawPlot(0);
  }

  /**
   * Draws a plot from the beginning.
   * @param {number} i Index of the plot container.
   */
  function drawPlot(i) {
    placeAxes(i);

    plotContainers[i].elt.querySelector(".zoom").hidden = views[i].zoom === 1;

    // The selected area follows the plot that shows it
    if (i == 0 && isAreaSelected) {
      // A very small one is still visible
      const side = Math.max(4, plotSize / views[0].zoom);
      const center = toScreen(1, views[0]);
      selectionRectangles[1].style('visibility', 'visible');
      selectionRectangles[1].position(center.x - side / 2 - bounds[1].west, center.y - side / 2 - bounds[1].north);
      selectionRectangles[1].size(side, side);
    }

    const c = (i == 1 || isAreaSelected) ? juliaPoint : undefined;
    if (i == 1 && !c) {
      paintPlot(1);
      return;
    }

    // A deeper view needs more iterations: with the infinite zoom, and from the second area on
    const isDeep = isZoomActive || (i == 0 && areas.length > 1);
    const iterations = isDeep ? Math.round(maxIteration * (1 + .5 * Math.log2(views[i].zoom))) : maxIteration;
    renderer.render(i, views[i], c, iterations, isDeep);
  }

  /**
   * Puts the picture of a plot on the canvas, with paths and points on it.
   * @param {number} i Index of the plot container.
   */
  function paintPlot(i) {
    const { west, north } = bounds[i];
    const ctx = sketch.drawingContext;

    ctx.save();
    ctx.beginPath();
    ctx.rect(west, north, plotSize, plotSize);
    ctx.clip();
    ctx.clearRect(west, north, plotSize, plotSize);
    ctx.drawImage(renderer.getPicture(i), west, north, plotSize, plotSize);

    const isMandelbrot = i == 0 && !isAreaSelected;
    if (paths[i] && (i == 1 || isMandelbrot)) {
      drawPath(paths[i], i);
    }

    setPointOptions();
    if (isMandelbrot) {
      drawnPoints.forEach(p => drawPoint(toScreen(0, p)));
    } else if (paths[i]) {
      drawPoint(toScreen(i, paths[i].z));
    }
    ctx.restore();

    if (i == 0) {
      placeHighlight(isMandelbrot);
    }
  }

  /**
   * Draws a point, if it is in the view or close to it.
   */
  function drawPoint(c) {
    if (Math.abs(c.x) < 1e5 && Math.abs(c.y) < 1e5) {
      sketch.point(c.x, c.y);
    }
  }

  /**
   * Moves the highlight to the last selected point.
   */
  function placeHighlight(isMandelbrot) {
    const c = selectedPoints[0] && toScreen(0, selectedPoints[0]);
    const isVisible = isMandelbrot && c && isInside(0, c);
    pointHighlight.style('visibility', isVisible ? 'visible' : 'hidden');
    if (isVisible) {
      pointHighlight.position(
        c.x - bounds[0].west - pointHighlightRadius - .25,
        c.y - bounds[0].north - pointHighlightRadius
      );
    }
  }

  /**
   * Moves the axes where 0 is, or hides them.
   * @param {number} i Index of the plot container.
   */
  function placeAxes(i) {
    const { x, y, zoom } = views[i];
    const across = 50 - precise.toNumber(x) * zoom * 25;
    const down = 50 + precise.toNumber(y) * zoom * 25;

    const place = (name, side, value, shift) => {
      const element = plotContainers[i].elt.querySelector(name);
      element.style.opacity = value > 0 && value < 100 ? 1 : 0;
      element.style[side] = Math.max(-1, Math.min(101, value)) - shift + "%";
    }
    place(".x.axis", "top", down, 0);
    place(".right.arrow", "top", down, 1.5);
    place(".y.axis", "left", across, 0);
    place(".up.arrow", "left", across, 1.5);
    drawMarks(i);
  }

  /**
   * Draws the numbers on the axes, and the circle of radius 1.
   * @param {number} i Index of the plot container.
   */
  function drawMarks(i) {
    const { zoom } = views[i];
    const center = { x: precise.toNumber(views[i].x), y: precise.toNumber(views[i].y) };
    const scale = pixelsPerUnit * zoom;
    const half = plotSize / 2;
    const zero = { x: half - center.x * scale, y: half + center.y * scale };
    let marks = "";

    // The part of the circle that is close to the view. With very deep zooms there are not enough digits
    if (zoom < 1e9) {
      const middle = Math.atan2(center.y, center.x);
      const width = Math.min(Math.PI, 6 / zoom);
      const points = [];
      for (let k = -60; k <= 60; k++) {
        const angle = middle + width * k / 60;
        points.push((half + (Math.cos(angle) - center.x) * scale).toFixed(1) + "," + (half - (Math.sin(angle) - center.y) * scale).toFixed(1));
      }
      marks += `<polyline class="unit-circle" points="${points.join(" ")}"/>`;
    }

    // About four numbers in the view: 1, 2 or 5 and its powers of ten
    const raw = 1 / zoom;
    const power = 10 ** Math.floor(Math.log10(raw) + 1e-9);
    const step = power * [1, 2, 5, 10].find(k => k * power >= raw * .999);
    const write = (value) => Math.abs(value) < 1e-3 ? value.toExponential(0) : String(+value.toPrecision(3));
    const isIn = (value) => value > 0 && value < plotSize;
    const edge = plotSize * .05;

    for (const axis of ["x", "y"]) {
      // The axis is not in the view
      if (!isIn(axis == "x" ? zero.y : zero.x)) continue;
      const first = Math.ceil((center[axis] - 2 / zoom) / step);
      for (let n = first; n * step <= center[axis] + 2 / zoom; n++) {
        const value = n * step;
        const at = axis == "x" ? zero.x + value * scale : zero.y - value * scale;
        if (n == 0 || at < edge || at > plotSize - edge) continue;
        if (axis == "x") {
          const below = zero.y < plotSize - 24;
          marks += `<path d="M${at} ${zero.y - 3}v6"/><text text-anchor="middle" x="${at}" y="${zero.y + (below ? 16 : -8)}">${write(value)}</text>`;
        } else {
          const right = zero.x < plotSize - 60;
          const number = Math.abs(value) === 1 ? (value < 0 ? "-i" : "i") : write(value) + "i";
          marks += `<path d="M${zero.x - 3} ${at}h6"/><text text-anchor="${right ? "start" : "end"}" x="${zero.x + (right ? 8 : -8)}" y="${at + 4}">${number}</text>`;
        }
      }
    }
    plotContainers[i].elt.querySelector(".marks").innerHTML = marks;
  }

  /**
   * Sets p5 options for drawing red points.
   */
  function setPointOptions() {
    sketch.stroke("#B01A00");
    sketch.strokeWeight(5);
  }

  /**
   * Plots the path of the point used to evaluate the Mandelbrot and Julia sets.
   * @param {Object} path      Points z and c in f(z) = z^2 + c (precise).
   * @param {Number} plotIndex Index of the plot container.
   */
  function drawPath(path, plotIndex) {
    let z = { x: precise.toNumber(path.z.x), y: precise.toNumber(path.z.y) };
    const c = { x: precise.toNumber(path.c.x), y: precise.toNumber(path.c.y) };
    const center = { x: precise.toNumber(views[plotIndex].x), y: precise.toNumber(views[plotIndex].y) };
    const scale = pixelsPerUnit * views[plotIndex].zoom;

    // Far away the lines have the same direction
    const far = (value) => Math.max(-1e6, Math.min(1e6, value));

    // Set drawing options
    setPointOptions();
    sketch.noFill();
    sketch.strokeWeight(1);

    sketch.beginShape();

    let i = 0, d;
    do {
      // Draws the first point in case of Julia set
      if (i > 0 || plotIndex == 1) {
        sketch.vertex(
          origins[plotIndex].x + far((z.x - center.x) * scale),
          origins[plotIndex].y - far((z.y - center.y) * scale)
        );
      }

      // z^2 + c
      z = {
        x: z.x * z.x - z.y * z.y + c.x,
        y: 2 * z.x * z.y + c.y
      };

      // |z^2 + c|^2
      d = z.x * z.x + z.y * z.y;
    } while (d <= 1e4 && ++i < maxIteration);

    sketch.endShape();
  }

}, "canvas");
