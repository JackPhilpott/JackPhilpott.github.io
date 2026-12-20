# jp-viz: the house style for charts and maps

One look for every chart and map on the site and in the project repos that feed it:
the site's palette and fonts, light and dark, thin marks, quiet axes. The colours
were checked with a colour-vision-deficiency validator: the six categorical slots
pass in adjacent order on both page colours, and the sequential and diverging
ramps change lightness evenly from end to end.

| File | For |
|---|---|
| `jp-viz.css` | the colours and fonts as CSS variables, for light and dark, plus legend, tooltip and tag styles |
| `jp-viz.js` | the same for interactive charts and maps in JavaScript (D3, Observable Plot): colour roles, stepped classes, formats, a legend, a tooltip, Plot defaults |
| `jp_viz.R` | the same for static figures in R (ggplot2): themes, scales, mark defaults and a saver that writes a light and a dark image |

## Colour roles

- **Categorical** (`cat-1` to `cat-6`): teal, orange, magenta, ochre, violet, green, always
  in that order and never cycled. Maps and scatter plots use the first two only. Ochre
  (`cat-4`) is below 3:1 contrast on the light page, so it always carries a label.
- **Highlight**: the orange (`cat-2`), for the one thing a figure is about.
- **Sequential** (`water-1` to `water-7`): light to dark for less to more on the light page,
  and dark to light on the dark page. `water-4` is the fill for a single series, and it
  clears 3:1 contrast on both page colours.
- **Diverging** (`rain-1` to `rain-7`, `veg-1` to `veg-7`): drier or browner below the grey
  midpoint (step 4), wetter or greener above it. The greener side of `veg` leans blue-green, so
  readers with red-green colour blindness can still tell it from the browner side.
- **Page and text**: `surface`, `ink`, `ink-2`, `grid`, `axis`, `border`, `faded` (context that
  is switched off) and `nodata`.

Text never takes a series colour; legends and labels use `ink` and `ink-2`.

## In a Quarto page (JavaScript)

Add the stylesheet and ship the module with the page:

```yaml
css: [../styles/viz/jp-viz.css]
resources: [../styles/viz/jp-viz.js]
```

Then import it from the page's own module:

```js
import * as V from "../../styles/viz/jp-viz.js";

path.setAttribute("fill", V.ramps.water[3]);           // var(--viz-water-4): follows light/dark
const i = V.classify(value, [0.1, 0.25, 0.5, 1, 2, 5]);  // class index, -1 for no data
host.append(V.legend({ title: "New open water, % of each county",
  colors: V.steps(V.ramps.water, 7), ticks: ["0.1", "0.25", "0.5", "1", "2", "5"] }));
Plot.plot({ style: V.plotStyle, marks: [Plot.lineY(rows, { x: "date", y: "rain", stroke: V.cat[0] })] });
```

Colours are CSS variables, so a light/dark switch needs no redraw. Respect
`V.reducedMotion()` for any animation. Put a small `.viz-tag` ("Maps: open rebuild data")
on every map that links to its credits.

## In R (ggplot2)

```r
source("styles/viz/jp_viz.R")   # or copy the file into the project
jp_fonts()                      # optional: fetches Source Sans 3, Archivo and IBM Plex Mono

draw <- function(mode) {
  ggplot(df, aes(month, km2)) +
    geom_col(fill = jp_col("water-4", mode)) +
    labs(title = "Open water by month") +
    theme_jp(mode)
}
jp_save(draw, "figures/open_water", width = 8, height = 4.5)
# figures/open_water-light.png and figures/open_water-dark.png
```

Also: `theme_jp_map()`, `scale_fill_jp_cat()` / `scale_colour_jp_cat()` (stops at six
categories), `jp_classify()` with `scale_fill_jp_classes("water" | "rain" | "veg")` for
stepped maps, and `jp_steps()`. Needs ggplot2 3.5 or later; with ggplot2 4.0 the theme
also sets the mark defaults (2 px lines, points at least 8 px across).

Show the two images on a page with Quarto's `.light-content` and `.dark-content` blocks.
Convert to WebP for the site.

## Fonts

Source Sans 3 (text), Archivo (headings) and IBM Plex Mono (tags), all under the SIL Open
Font Licence; the site loads them from Google Fonts.
