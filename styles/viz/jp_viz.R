# jp_viz.R: the house style for static charts and maps on jackphilpott.github.io.
#
# The same colours, fonts and mark defaults as jp-viz.css and jp-viz.js in this
# folder, for ggplot2 figures saved as images. A figure for the site is drawn
# twice, once on the light page colour and once on the dark one, and the page
# shows the one that matches the reader's theme. See README.md in this folder.
#
# Needs ggplot2 (3.5 or later). Optional: ragg, for sharper text, and
# systemfonts 1.2 or later, which fetches the site fonts (SIL Open Font Licence).
#
#   source("jp_viz.R")
#   jp_fonts()                       # once per session, optional
#   draw <- function(mode) {
#     ggplot(df, aes(month, km2)) +
#       geom_col(fill = jp_col("water-4", mode)) +
#       theme_jp(mode)
#   }
#   jp_save(draw, "figures/new_water", width = 8, height = 4.5)
#   # writes figures/new_water-light.png and figures/new_water-dark.png

# Colours ---------------------------------------------------------------------
# Kept in step with jp-viz.css. Categorical slots are used in this order and
# never cycled; maps and scatter plots use the first two only. Slot 4 (ochre)
# is under 3:1 contrast on the light page, so it always needs a text label.
# The sequential and diverging ramps have 7 steps; in dark mode they run from
# dark to light, so "less" recedes into the page.
jp_colours <- list(
  light = list(
    surface = "#F6F8F8", ink = "#16252B", ink2 = "#50636A", grid = "#DCE5E7",
    axis = "#A3B3B8", border = "#D6E1E3", faded = "#DDE3E4", nodata = "#EDF1F2",
    cat = c("#007a9f", "#dd6f23", "#c65491", "#d8a020", "#7d5abc", "#3f9c53"),
    water = c("#daeef3", "#a4d3e2", "#70b6d0", "#4198bb", "#1c7ea4", "#036389", "#01496b"),
    rain = c("#895522", "#bc8237", "#d9b887", "#e0e3e5", "#93c7d9", "#3f9bbe", "#076c92"),
    veg = c("#8c5329", "#c17e3e", "#ddb689", "#e1e3e1", "#a8ca96", "#66a159", "#357339")
  ),
  dark = list(
    surface = "#0E181C", ink = "#DCE6E8", ink2 = "#93A8AE", grid = "#1F3238",
    axis = "#3E555C", border = "#24393F", faded = "#26353A", nodata = "#172328",
    cat = c("#45a5cb", "#e57a35", "#d76aa2", "#c6931f", "#9c7fd7", "#50ac62"),
    water = c("#1c303d", "#23485d", "#28647f", "#2d80a0", "#41a1c0", "#6bc1da", "#a5e1f1"),
    rain = c("#e1b671", "#bd853f", "#8a5e36", "#3a3e3f", "#3b708a", "#429fc1", "#77cce6"),
    veg = c("#e7b375", "#c28246", "#8c5c3a", "#3b3e3b", "#467748", "#69a45c", "#9fce85")
  )
)

# A colour by name: "ink", "water" (all 7 steps), "water-4" (one step),
# "cat-2", or "highlight" (the second categorical slot).
jp_col <- function(name, mode = c("light", "dark")) {
  mode <- match.arg(mode)
  pal <- jp_colours[[mode]]
  if (name == "highlight") return(pal$cat[2])
  parts <- regmatches(name, regexec("^([a-z]+)-([0-9])$", name))[[1]]
  if (length(parts) == 3) return(unname(pal[[parts[2]]][as.integer(parts[3])]))
  if (!name %in% names(pal)) stop("jp_col: no colour called '", name, "'")
  unname(pal[[name]])
}

# n steps of a 7-step ramp, spread from end to end (the same rule as steps() in jp-viz.js).
jp_steps <- function(ramp, n) {
  if (n >= length(ramp)) return(ramp)
  ramp[round((seq_len(n) - 1) * (length(ramp) - 1) / (n - 1)) + 1]
}

# Values to ordered classes for a stepped map or legend: below the first break,
# between breaks, and at or above the last (the same rule as classify() in jp-viz.js).
jp_classify <- function(x, breaks, unit = "") {
  lab <- format(breaks, trim = TRUE, drop0trailing = TRUE, big.mark = ",")
  labels <- c(
    paste0("under ", lab[1], unit),
    paste0(utils::head(lab, -1), "–", utils::tail(lab, -1), unit),
    paste0(lab[length(lab)], unit, " or more")
  )
  cut(x, c(-Inf, breaks, Inf), labels = labels, right = FALSE, ordered_result = TRUE)
}

# Fonts -------------------------------------------------------------------------
jp_font_names <- c(body = "Source Sans 3", head = "Archivo", mono = "IBM Plex Mono")

# Makes the site fonts available to R, downloading them if needed, and records
# which ones worked. Without this, or offline, figures fall back to "sans".
jp_fonts <- function() {
  got <- c(body = "sans", head = "sans", mono = "mono")
  if (requireNamespace("systemfonts", quietly = TRUE) &&
      utils::packageVersion("systemfonts") >= "1.2.0") {
    for (k in names(jp_font_names)) {
      ok <- tryCatch(systemfonts::require_font(jp_font_names[[k]], fallback = got[[k]]),
                     error = function(e) FALSE)
      if (!isFALSE(ok)) got[[k]] <- jp_font_names[[k]]
    }
  }
  options(jp.viz.fonts = got)
  invisible(got)
}

jp_font <- function(role = c("body", "head", "mono")) {
  role <- match.arg(role)
  getOption("jp.viz.fonts", c(body = "sans", head = "sans", mono = "mono"))[[role]]
}

# Themes ------------------------------------------------------------------------
# Charts: hairline horizontal grid, no vertical grid, quiet axes, legend on top.
# With ggplot2 4.0 or later the theme also sets the mark defaults (ink, page
# colour, 2 px lines, points at least 8 px across), so geoms follow the mode.
theme_jp <- function(mode = c("light", "dark"), base_size = 12) {
  mode <- match.arg(mode)
  p <- jp_colours[[mode]]
  body <- jp_font("body")
  th <- ggplot2::theme_minimal(base_size = base_size, base_family = body) +
    ggplot2::theme(
      plot.background = ggplot2::element_rect(fill = p$surface, colour = NA),
      panel.background = ggplot2::element_rect(fill = p$surface, colour = NA),
      text = ggplot2::element_text(colour = p$ink2),
      plot.title = ggplot2::element_text(family = jp_font("head"), face = "bold", colour = p$ink,
                                         size = base_size * 1.3, margin = ggplot2::margin(b = 4)),
      plot.subtitle = ggplot2::element_text(colour = p$ink2, margin = ggplot2::margin(b = 10)),
      plot.caption = ggplot2::element_text(colour = p$ink2, size = base_size * 0.8, hjust = 0),
      plot.title.position = "plot",
      plot.caption.position = "plot",
      axis.text = ggplot2::element_text(colour = p$ink2, size = base_size * 0.85),
      axis.title = ggplot2::element_text(colour = p$ink2, size = base_size * 0.85),
      axis.line.x = ggplot2::element_line(colour = p$axis, linewidth = 0.4),
      axis.ticks = ggplot2::element_blank(),
      panel.grid.major.y = ggplot2::element_line(colour = p$grid, linewidth = 0.35),
      panel.grid.major.x = ggplot2::element_blank(),
      panel.grid.minor = ggplot2::element_blank(),
      legend.position = "top",
      legend.justification = "left",
      legend.title = ggplot2::element_text(colour = p$ink, face = "bold", size = base_size * 0.85),
      legend.text = ggplot2::element_text(colour = p$ink2, size = base_size * 0.85),
      strip.text = ggplot2::element_text(colour = p$ink, face = "bold", hjust = 0),
      plot.margin = ggplot2::margin(12, 14, 10, 10)
    )
  if (utils::packageVersion("ggplot2") >= "4.0.0") {
    th <- th + ggplot2::theme(geom = ggplot2::element_geom(
      ink = p$ink, paper = p$surface, accent = p$cat[2],
      linewidth = 0.55, borderwidth = 0.3, pointsize = 2.2, family = body
    ))
  }
  th
}

# Maps: no axes or grid; the same page colour, type and legend as charts.
theme_jp_map <- function(mode = c("light", "dark"), base_size = 12) {
  mode <- match.arg(mode)
  theme_jp(mode, base_size) +
    ggplot2::theme(
      axis.text = ggplot2::element_blank(),
      axis.title = ggplot2::element_blank(),
      axis.line.x = ggplot2::element_blank(),
      panel.grid.major.y = ggplot2::element_blank()
    )
}

# For ggplot2 before 4.0, which has no theme-based mark defaults. Changes the
# defaults for the whole session, so call it again when you switch mode.
jp_geom_defaults <- function(mode = c("light", "dark")) {
  mode <- match.arg(mode)
  p <- jp_colours[[mode]]
  ggplot2::update_geom_defaults("line", list(colour = p$cat[1], linewidth = 0.55))
  ggplot2::update_geom_defaults("point", list(colour = p$cat[1], size = 2.2))
  ggplot2::update_geom_defaults("col", list(fill = p$cat[1], colour = NA))
  ggplot2::update_geom_defaults("bar", list(fill = p$cat[1], colour = NA))
  ggplot2::update_geom_defaults("text", list(colour = p$ink, family = jp_font("body")))
  invisible(NULL)
}

# Scales ------------------------------------------------------------------------
# Categorical colours in the fixed order. More than six series should fold into
# "Other" or become small multiples, so this stops rather than inventing a colour.
jp_cat_palette <- function(mode) {
  force(mode)
  function(n) {
    if (n > 6) stop("jp_viz: more than 6 categories; fold the rest into 'Other' or use small multiples")
    jp_colours[[mode]]$cat[seq_len(n)]
  }
}
scale_fill_jp_cat <- function(mode = c("light", "dark"), ...) {
  mode <- match.arg(mode)
  ggplot2::discrete_scale(aesthetics = "fill", palette = jp_cat_palette(mode), ...)
}
scale_colour_jp_cat <- function(mode = c("light", "dark"), ...) {
  mode <- match.arg(mode)
  ggplot2::discrete_scale(aesthetics = "colour", palette = jp_cat_palette(mode), ...)
}

# Stepped colours for classes made with jp_classify(): one colour per class from
# a ramp ("water", "rain" or "veg"), missing values in the no-data grey, and
# every class kept in the legend.
scale_fill_jp_classes <- function(ramp = c("water", "rain", "veg"), mode = c("light", "dark"), ...) {
  ramp <- match.arg(ramp)
  mode <- match.arg(mode)
  cols <- jp_colours[[mode]][[ramp]]
  ggplot2::discrete_scale(
    aesthetics = "fill", palette = function(n) jp_steps(cols, n),
    na.value = jp_colours[[mode]]$nodata, drop = FALSE, ...
  )
}

# Saving ------------------------------------------------------------------------
# Draws the figure once per mode and saves <file>-light.png and <file>-dark.png
# on the matching page colour. `plot` is a function of the mode that returns a
# ggplot (so colours and theme can follow it), or one ggplot for a single mode.
jp_save <- function(plot, file, width = 8, height = 5, modes = c("light", "dark"), dpi = 192, ...) {
  dir.create(dirname(file), showWarnings = FALSE, recursive = TRUE)
  device <- if (requireNamespace("ragg", quietly = TRUE)) ragg::agg_png else "png"
  if (inherits(plot, "ggplot")) modes <- modes[1]
  out <- character()
  for (m in modes) {
    if (utils::packageVersion("ggplot2") < "4.0.0") jp_geom_defaults(m)
    g <- if (is.function(plot)) plot(m) else plot
    path <- paste0(file, "-", m, ".png")
    ggplot2::ggsave(path, g, width = width, height = height, dpi = dpi,
                    device = device, bg = jp_colours[[m]]$surface, ...)
    out <- c(out, path)
  }
  invisible(out)
}
