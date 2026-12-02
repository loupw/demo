// Data explorer: tabs per dataset, sortable/filterable table, charts that follow
// the filters. Configuration comes from the JSON block in data.html, which is
// built from _data/datasets.yml and _data/explorer.yml.
(function () {
  const cfg = JSON.parse(document.getElementById("explorer-config").textContent);
  const datasets = cfg.datasets || [];
  const ex = cfg.explorer || {};
  const TABLE_LIMIT = ex.table_limit || 500;
  const MAX_DROPDOWN = ex.max_dropdown || 30;
  const FILTER_OVERRIDES = ex.filters || {};
  const CHARTS = ex.charts || [];
  const ACCENT = "#2563eb";
  const EMPTY = "(empty)";

  const tabsEl = d3.select("#tabs");
  const downloadEl = d3.select("#download");
  const chartsEl = d3.select("#charts");
  const headerRow = d3.select("#header-row");
  const filterRow = d3.select("#filter-row");
  const body = d3.select("#body");
  const meta = d3.select("#meta");

  const cache = {};        // dataset id -> {columns, rows, numeric, filterType}
  let current = null;      // current cache entry
  let filters = {};        // col -> string | {min, max}
  let sortCol = null, sortDir = 1;
  let charts = [];         // [{update(rows)}]

  const url = path => (cfg.base || "") + path;
  const isEmpty = v => v === undefined || v === null || String(v).trim() === "";
  const label = v => (isEmpty(v) ? EMPTY : v);

  // ---------- tabs ----------
  tabsEl.selectAll("button")
    .data(datasets)
    .join("button")
    .attr("class", "tab")
    .text(d => d.label)
    .on("click", (e, d) => { location.hash = d.id; });

  window.addEventListener("hashchange", selectFromHash);
  selectFromHash();

  function selectFromHash() {
    const id = location.hash.slice(1);
    const ds = datasets.find(d => d.id === id) || datasets[0];
    if (ds) showDataset(ds);
    else meta.text("No datasets configured (_data/datasets.yml).");
  }

  async function showDataset(ds) {
    tabsEl.selectAll("button").classed("active", d => d.id === ds.id);
    downloadEl.html("");
    downloadEl.append("a")
      .attr("href", url(ds.file))
      .attr("download", "")
      .text(`Download ${ds.label} (${[ds.format, ds.size].filter(Boolean).join(", ")})`);

    if (!cache[ds.id]) {
      meta.text("Loading…");
      try {
        cache[ds.id] = prepare(await d3.csv(url(ds.file)));
      } catch (err) {
        meta.text(`Failed to load ${ds.file}: ${err}`);
        return;
      }
    }
    current = cache[ds.id];
    filters = {};
    sortCol = null; sortDir = 1;
    buildHead();
    buildCharts();
    render();
  }

  // ---------- column typing ----------
  function prepare(rows) {
    const columns = rows.columns;
    const numeric = {}, filterType = {}, options = {};
    columns.forEach(c => {
      const vals = rows.map(d => d[c]).filter(v => !isEmpty(v));
      numeric[c] = vals.length > 0 && vals.every(v => !isNaN(Number(v)));
      const distinct = Array.from(new Set(rows.map(d => label(d[c]))));
      options[c] = numeric[c]
        ? distinct.sort((a, b) => Number(a) - Number(b))
        : distinct.sort(d3.ascending);
      filterType[c] = FILTER_OVERRIDES[c]
        || (numeric[c] ? "range" : distinct.length <= MAX_DROPDOWN ? "select" : "text");
    });
    return { columns, rows, numeric, filterType, options };
  }

  // ---------- table head: sortable headers + filter widgets ----------
  function buildHead() {
    const { columns, filterType, options, rows } = current;

    headerRow.selectAll("th")
      .data(columns)
      .join("th")
      .attr("class", "sortable")
      .html(c => c + '<span class="arrow"></span>')
      .on("click", (event, col) => {
        if (sortCol === col) sortDir = -sortDir;
        else { sortCol = col; sortDir = 1; }
        render();
      });

    filterRow.selectAll("th").remove();
    const ths = filterRow.selectAll("th").data(columns).join("th");
    ths.each(function (col) {
      const th = d3.select(this);
      const type = filterType[col];
      if (type === "select") {
        const sel = th.append("select").on("change", e => {
          filters[col] = e.target.value;
          render();
        });
        sel.append("option").attr("value", "").text("All");
        sel.selectAll("option.v").data(options[col]).join("option")
          .attr("class", "v").attr("value", d => d).text(d => d);
      } else if (type === "range") {
        const nums = rows.map(d => d[col]).filter(v => !isEmpty(v)).map(Number);
        const [lo, hi] = d3.extent(nums);
        const box = th.append("div").attr("class", "range");
        const f = (filters[col] = { min: null, max: null });
        ["min", "max"].forEach(k => {
          box.append("input")
            .attr("type", "number")
            .attr("placeholder", k === "min" ? lo : hi)
            .attr("title", k)
            .on("input", e => {
              const v = e.target.value.trim();
              f[k] = v === "" ? null : Number(v);
              render();
            });
        });
      } else if (type === "text") {
        th.append("input")
          .attr("type", "text")
          .attr("placeholder", "search…")
          .on("input", e => {
            filters[col] = e.target.value.trim().toLowerCase();
            render();
          });
      }
      // "none": no widget
    });
  }

  function matches(d) {
    const { columns, filterType } = current;
    return columns.every(c => {
      const f = filters[c];
      if (f === undefined || f === null || f === "") return true;
      const v = d[c];
      switch (filterType[c]) {
        case "select": return label(v) === f;
        case "range": {
          if (f.min === null && f.max === null) return true;
          if (isEmpty(v)) return false;
          const n = Number(v);
          return (f.min === null || n >= f.min) && (f.max === null || n <= f.max);
        }
        case "text": return String(v).toLowerCase().includes(f);
        default: return true;
      }
    });
  }

  // ---------- render: filter, sort, table, charts ----------
  function render() {
    const { columns, rows: all, numeric } = current;
    let rows = all.filter(matches);

    if (sortCol) {
      const num = numeric[sortCol];
      rows = rows.slice().sort((a, b) => {
        const va = a[sortCol], vb = b[sortCol];
        if (isEmpty(va) || isEmpty(vb)) return isEmpty(va) - isEmpty(vb); // empties last
        return (num ? Number(va) - Number(vb) : d3.ascending(va, vb)) * sortDir;
      });
    }

    headerRow.selectAll("th")
      .classed("sort-asc", c => c === sortCol && sortDir === 1)
      .classed("sort-desc", c => c === sortCol && sortDir === -1);

    const shown = rows.slice(0, TABLE_LIMIT);
    const tr = body.selectAll("tr").data(shown).join("tr");
    tr.selectAll("td")
      .data(d => columns.map(c => d[c]))
      .join("td")
      .text(v => v);

    const fmt = d3.format(",");
    meta.text(
      (rows.length > shown.length
        ? `Showing first ${fmt(shown.length)} of ${fmt(rows.length)} matching rows`
        : `Showing ${fmt(rows.length)} matching rows`) +
      ` (${fmt(all.length)} total) · ${columns.length} columns`
    );

    charts.forEach(ch => ch.update(rows));
  }

  // ---------- charts ----------
  function buildCharts() {
    chartsEl.selectAll("*").remove();
    const has = c => current.columns.includes(c);
    charts = CHARTS.map(spec => {
      const cols = spec.columns || [spec.column, spec.by].filter(Boolean);
      if (!cols.length || !cols.every(has)) return null;
      const card = chartsEl.append("section").attr("class", "chart-card");
      card.append("h2").text(spec.title || cols.join(" / "));
      if (spec.type === "hist") return histChart(card, spec);
      if (spec.type === "count") return countChart(card, spec);
      if (spec.type === "grouped") return groupedChart(card, spec);
      if (spec.type === "compare") return compareChart(card, spec);
      card.append("p").attr("class", "chart-sub").text(`Unknown chart type: ${spec.type}`);
      return null;
    }).filter(Boolean);
  }

  // Histogram of a numeric column; bins fixed from the full dataset.
  function histChart(card, spec) {
    const col = spec.column;
    const allVals = current.rows.map(d => d[col]).filter(v => !isEmpty(v)).map(Number);
    const x = d3.scaleLinear().domain(d3.extent(allVals)).nice();
    const binner = d3.bin().domain(x.domain()).thresholds(x.ticks(spec.bins || 10));

    const margin = { top: 10, right: 16, bottom: 34, left: 44 };
    const W = 560, H = 220;
    const innerW = W - margin.left - margin.right, innerH = H - margin.top - margin.bottom;
    x.range([0, innerW]);
    card.append("p").attr("class", "chart-sub").text(`Rows per ${col} range — follows the filters.`);
    const svg = card.append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("preserveAspectRatio", "xMinYMin meet");
    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);
    const xAxisG = g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`);
    const yAxisG = g.append("g").attr("class", "axis");
    const barsG = g.append("g");
    xAxisG.call(d3.axisBottom(x).ticks(Math.min(10, spec.bins || 10)).tickFormat(d3.format("~g")));

    return {
      update(rows) {
        const bins = binner(rows.map(d => d[col]).filter(v => !isEmpty(v)).map(Number));
        const y = d3.scaleLinear().domain([0, d3.max(bins, b => b.length) || 1]).nice().range([innerH, 0]);
        yAxisG.call(d3.axisLeft(y).ticks(5).tickFormat(d3.format("d")));
        barsG.selectAll("rect")
          .data(bins, b => b.x0)
          .join("rect")
          .attr("fill", ACCENT)
          .attr("x", b => x(b.x0) + 1)
          .attr("width", b => Math.max(0, x(b.x1) - x(b.x0) - 2))
          .transition().duration(250)
          .attr("y", b => y(b.length))
          .attr("height", b => innerH - y(b.length));
      }
    };
  }

  // Count of rows per value (single series).
  function countChart(card, spec) {
    const col = spec.column;
    const keys = categoryDomain(col, spec);
    card.append("p").attr("class", "chart-sub").text(`Rows per ${col} — follows the filters.`);
    const draw = hbars(card, keys, ["count"]);
    return {
      update(rows) {
        const counts = d3.rollup(rows, v => v.length, d => label(d[col]));
        draw(k => ({ count: counts.get(k) || 0 }));
      }
    };
  }

  // Rows per value of `column`, split by `by`.
  function groupedChart(card, spec) {
    const col = spec.column, by = spec.by;
    const keys = categoryDomain(col, spec);
    const series = categoryDomain(by, { order: "value" });
    card.append("p").attr("class", "chart-sub").text(`Rows per ${col}, split by ${by} — follows the filters.`);
    const draw = hbars(card, keys, series);
    return {
      update(rows) {
        const counts = d3.rollup(rows, v => v.length, d => label(d[col]), d => label(d[by]));
        draw(k => {
          const m = counts.get(k) || new Map();
          return Object.fromEntries(series.map(s => [s, m.get(s) || 0]));
        });
      }
    };
  }

  // Top values of two columns side by side (e.g. birth vs. residence place).
  function compareChart(card, spec) {
    const [a, b] = spec.columns;
    const top = spec.top || 10;
    const keys = Array.from(new Set([
      ...categoryDomain(a, { top }), ...categoryDomain(b, { top })
    ]));
    card.append("p").attr("class", "chart-sub").text(`Top ${top} values of ${a} and ${b} — follows the filters.`);
    const draw = hbars(card, keys, [a, b]);
    return {
      update(rows) {
        const ca = d3.rollup(rows, v => v.length, d => label(d[a]));
        const cb = d3.rollup(rows, v => v.length, d => label(d[b]));
        draw(k => ({ [a]: ca.get(k) || 0, [b]: cb.get(k) || 0 }));
      }
    };
  }

  // Category order from the full dataset, so bars don't jump while filtering.
  function categoryDomain(col, spec) {
    const counts = d3.rollup(current.rows, v => v.length, d => label(d[col]));
    let keys = Array.from(counts.keys());
    if (spec.order === "value") {
      keys.sort(current.numeric[col] ? (x, y) => Number(x) - Number(y) : d3.ascending);
    } else {
      keys.sort((x, y) => counts.get(y) - counts.get(x) || d3.ascending(x, y));
    }
    if (spec.top) keys = keys.slice(0, spec.top);
    return keys;
  }

  // Horizontal (grouped) bar chart. Returns draw(valueFn) where valueFn(key) → {series: n}.
  function hbars(card, keys, series) {
    const multi = series.length > 1;
    const color = multi ? d3.scaleOrdinal(series, d3.schemeTableau10) : () => ACCENT;
    const rowH = multi ? Math.max(10, 6 * series.length + 8) : 18;
    const labelW = Math.min(180, 12 + 6.5 * d3.max(keys, k => String(k).length) || 40);
    const margin = { top: 4, right: 36, bottom: 24, left: labelW };
    const W = 560;
    const innerW = W - margin.left - margin.right;
    const innerH = keys.length * rowH;
    const H = innerH + margin.top + margin.bottom;

    if (multi) {
      const legend = card.append("div").attr("class", "chart-sub legend");
      series.forEach(s => {
        const item = legend.append("span").style("margin-right", "12px");
        item.append("span").style("display", "inline-block").style("width", "10px").style("height", "10px")
          .style("margin-right", "4px").style("background", color(s));
        item.append("span").text(s);
      });
    }

    const svg = card.append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("preserveAspectRatio", "xMinYMin meet");
    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);
    const y = d3.scaleBand().domain(keys).range([0, innerH]).padding(0.2);
    const y1 = d3.scaleBand().domain(series).range([0, y.bandwidth()]).padding(0.05);
    const yAxisG = g.append("g").attr("class", "axis").call(d3.axisLeft(y).tickSizeOuter(0));
    yAxisG.selectAll("text").text(t => (String(t).length > 28 ? String(t).slice(0, 27) + "…" : t))
      .append("title").text(t => t);
    const xAxisG = g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`);
    const groups = g.append("g").selectAll("g").data(keys).join("g")
      .attr("transform", k => `translate(0,${y(k)})`);

    return function draw(valueFn) {
      const data = keys.map(k => ({ key: k, v: valueFn(k) }));
      const max = d3.max(data, d => d3.max(series, s => d.v[s])) || 1;
      const x = d3.scaleLinear().domain([0, max]).nice().range([0, innerW]);
      xAxisG.call(d3.axisBottom(x).ticks(5).tickFormat(d3.format("d")));

      groups.data(data, d => d.key).each(function (d) {
        const cells = series.map(s => ({ s, n: d.v[s] }));
        const grp = d3.select(this);
        grp.selectAll("rect").data(cells, c => c.s).join("rect")
          .attr("fill", c => color(c.s))
          .attr("y", c => y1(c.s))
          .attr("height", y1.bandwidth())
          .attr("x", 0)
          .transition().duration(250)
          .attr("width", c => x(c.n));
        grp.selectAll("text.bar-label").data(cells, c => c.s).join("text")
          .attr("class", "bar-label")
          .attr("dominant-baseline", "middle")
          .attr("y", c => y1(c.s) + y1.bandwidth() / 2)
          .attr("x", c => x(c.n) + 3)
          .text(c => (multi && y1.bandwidth() < 9) ? "" : (c.n || ""));
      });
    };
  }
})();
