## Julia Set Visualizer

A simple Julia set visualizer application.

By clicking in the plot area where the Mandelbrot set is displayed, the corresponding complex point *c* is selected and the Julia set for *f(z) = z^2 + c* is displayed in the other plot area. By dragging on the Julia set plot, an area is selected and the the zoomed in version of the plot is produced. The deselection is achieved with a single click. In the zoomed in version another area can be selected, and so on: a single click there goes back to the one before.

With *∞ zoom* on, both plots can be zoomed with the wheel or with two fingers, up to 10^100 times, and moved by dragging. The dot in the corner of a plot goes back to the whole set. A deeper view gets more iterations by itself.

The coordinates of the mouse position and the selected points can be shown or hidden via the designated toggle button.

Math mode allows to selected a point *z* in both the Mandelbrot and Julia set plots and trace its path during the construction algorithm.

The number of max iterations can also be changed. If set too high, a warning signal is displayed.

---

Created by: *Camilla Cassanelli, Mattia Viscariello, Matteo Bramardi*.