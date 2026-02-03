"use strict";
(() => {
  // src/filters.ts
  (() => {
    const $ = window.OpenSeadragon;
    if (!$) {
      throw new Error("OpenSeadragon is missing.");
    }
    $.Viewer.prototype.setFilterOptions = function(options) {
      if (!this.filterPluginInstance) {
        const nextOptions = options || {};
        nextOptions.viewer = this;
        this.filterPluginInstance = new $.FilterPlugin(nextOptions);
      } else {
        setOptions(this.filterPluginInstance, options);
      }
    };
    $.FilterPlugin = function(options) {
      const nextOptions = options || {};
      if (!nextOptions.viewer) {
        throw new Error("A viewer must be specified.");
      }
      const self = this;
      this.viewer = nextOptions.viewer;
      this.viewer.addHandler("tile-loaded", tileLoadedHandler);
      this.viewer.addHandler("tile-drawing", tileDrawingHandler);
      this.filterIncrement = 0;
      setOptions(this, nextOptions);
      function tileLoadedHandler(event) {
        const processors = getFiltersProcessors(self, event.tiledImage);
        if (processors.length === 0) {
          return;
        }
        const tile = event.tile;
        const image = event.data || event.image;
        if (image !== null && image !== void 0) {
          const canvas = window.document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(image, 0, 0);
          tile._renderedContext = context;
          const callback = event.getCompletionCallback();
          applyFilters(context, processors, callback);
          tile._filterIncrement = self.filterIncrement;
        }
      }
      function applyFilters(context, filtersProcessors, callback) {
        if (callback) {
          const currentIncrement = self.filterIncrement;
          const callbacks = [];
          for (let i = 0; i < filtersProcessors.length - 1; i += 1) {
            ((index) => {
              callbacks[index] = () => {
                if (self.filterIncrement !== currentIncrement) {
                  return;
                }
                filtersProcessors[index + 1](context, callbacks[index + 1]);
              };
            })(i);
          }
          callbacks[filtersProcessors.length - 1] = () => {
            if (self.filterIncrement !== currentIncrement) {
              return;
            }
            callback();
          };
          filtersProcessors[0](context, callbacks[0]);
        } else {
          for (let i = 0; i < filtersProcessors.length; i += 1) {
            filtersProcessors[i](context, () => {
            });
          }
        }
      }
      function tileDrawingHandler(event) {
        const tile = event.tile;
        const rendered = event.rendered;
        if (rendered._filterIncrement === self.filterIncrement) {
          return;
        }
        const processors = getFiltersProcessors(self, event.tiledImage);
        if (processors.length === 0) {
          if (rendered._originalImageData) {
            rendered.putImageData(rendered._originalImageData, 0, 0);
            delete rendered._originalImageData;
          }
          rendered._filterIncrement = self.filterIncrement;
          return;
        }
        if (rendered._originalImageData) {
          rendered.putImageData(rendered._originalImageData, 0, 0);
        } else {
          rendered._originalImageData = rendered.getImageData(0, 0, rendered.canvas.width, rendered.canvas.height);
        }
        if (tile._renderedContext) {
          if (tile._filterIncrement === self.filterIncrement) {
            const imgData = tile._renderedContext.getImageData(
              0,
              0,
              tile._renderedContext.canvas.width,
              tile._renderedContext.canvas.height
            );
            rendered.putImageData(imgData, 0, 0);
            delete tile._renderedContext;
            delete tile._filterIncrement;
            rendered._filterIncrement = self.filterIncrement;
            return;
          }
          delete tile._renderedContext;
          delete tile._filterIncrement;
        }
        applyFilters(rendered, processors);
        rendered._filterIncrement = self.filterIncrement;
      }
    };
    function setOptions(instance, options) {
      const nextOptions = options || {};
      const filters = nextOptions.filters;
      instance.filters = !filters ? [] : Array.isArray(filters) ? filters : [filters];
      for (let i = 0; i < instance.filters.length; i += 1) {
        const filter = instance.filters[i];
        if (!filter.processors) {
          throw new Error("Filter processors must be specified.");
        }
        filter.processors = Array.isArray(filter.processors) ? filter.processors : [filter.processors];
      }
      instance.filterIncrement += 1;
      if (nextOptions.loadMode === "sync") {
        instance.viewer.forceRedraw();
      } else {
        let itemsToReset = [];
        for (let i = 0; i < instance.filters.length; i += 1) {
          const filter = instance.filters[i];
          if (!filter.items) {
            itemsToReset = getAllItems(instance.viewer.world);
            break;
          }
          if (Array.isArray(filter.items)) {
            for (let j = 0; j < filter.items.length; j += 1) {
              addItemToReset(filter.items[j], itemsToReset);
            }
          } else {
            addItemToReset(filter.items, itemsToReset);
          }
        }
        for (let i = 0; i < itemsToReset.length; i += 1) {
          itemsToReset[i].reset();
        }
      }
    }
    function addItemToReset(item, itemsToReset) {
      if (itemsToReset.indexOf(item) >= 0) {
        throw new Error("An item can not have filters assigned multiple times.");
      }
      itemsToReset.push(item);
    }
    function getAllItems(world) {
      const result = [];
      for (let i = 0; i < world.getItemCount(); i += 1) {
        result.push(world.getItemAt(i));
      }
      return result;
    }
    function getFiltersProcessors(instance, item) {
      if (instance.filters.length === 0) {
        return [];
      }
      let globalProcessors = null;
      for (let i = 0; i < instance.filters.length; i += 1) {
        const filter = instance.filters[i];
        if (!filter.items) {
          globalProcessors = filter.processors;
        } else if (filter.items === item || Array.isArray(filter.items) && filter.items.indexOf(item) >= 0) {
          return filter.processors;
        }
      }
      return globalProcessors ? globalProcessors : [];
    }
    const sampleStops = (stops, t) => {
      let lower = stops[0];
      let upper = stops[stops.length - 1];
      for (let i = 0; i < stops.length; i += 1) {
        if (stops[i].stop >= t) {
          upper = stops[i];
          lower = stops[Math.max(0, i - 1)];
          break;
        }
      }
      if (upper.stop === lower.stop) {
        return upper.color.slice();
      }
      const localT = (t - lower.stop) / (upper.stop - lower.stop);
      const r = Math.round(lower.color[0] + (upper.color[0] - lower.color[0]) * localT);
      const g = Math.round(lower.color[1] + (upper.color[1] - lower.color[1]) * localT);
      const b = Math.round(lower.color[2] + (upper.color[2] - lower.color[2]) * localT);
      return [r, g, b];
    };
    const buildColormap = (stops) => {
      const map = [];
      for (let i = 0; i < 256; i += 1) {
        const t = i / 255;
        map[i] = sampleStops(stops, t);
      }
      return map;
    };
    const colormapCache = /* @__PURE__ */ new Map();
    const getColormap = (preset) => {
      const cached = colormapCache.get(preset);
      if (cached) {
        return cached;
      }
      let result = null;
      switch (preset) {
        case "hot":
          result = buildColormap([
            { stop: 0, color: [0, 0, 0] },
            { stop: 0.4, color: [255, 0, 0] },
            { stop: 0.7, color: [255, 255, 0] },
            { stop: 1, color: [255, 255, 255] }
          ]);
          break;
        case "cool":
          result = buildColormap([
            { stop: 0, color: [0, 0, 0] },
            { stop: 0.5, color: [0, 128, 255] },
            { stop: 1, color: [255, 255, 255] }
          ]);
          break;
        case "gray":
        case "":
          result = buildColormap(
            [{ stop: 0, color: [0, 0, 0] }, { stop: 1, color: [255, 255, 255] }]
          );
          break;
        default:
          return null;
      }
      colormapCache.set(preset, result);
      return result;
    };
    const clampByte = (value) => {
      if (value < 0) {
        return 0;
      }
      if (value > 255) {
        return 255;
      }
      return value;
    };
    const hexToRgb = (hex) => {
      if (!hex) {
        return null;
      }
      let cleaned = hex.trim();
      if (cleaned.startsWith("#")) {
        cleaned = cleaned.slice(1);
      }
      if (cleaned.length === 3) {
        cleaned = cleaned.split("").map((ch) => ch + ch).join("");
      }
      if (cleaned.length !== 6) {
        return null;
      }
      const value = parseInt(cleaned, 16);
      if (Number.isNaN(value)) {
        return null;
      }
      return [
        value >> 16 & 255,
        value >> 8 & 255,
        value & 255
      ];
    };
    const boxBlur = (input, width, height, radius, grayscale) => {
      const size = width * height;
      const output = new Uint8ClampedArray(input.length);
      if (!radius) {
        output.set(input);
        return output;
      }
      const windowSize = radius * 2 + 1;
      const invWindowSize = 1 / windowSize;
      if (grayscale) {
        const temp2 = new Uint8ClampedArray(size);
        for (let y = 0; y < height; y += 1) {
          let sum = 0;
          for (let x = -radius; x <= radius; x += 1) {
            const cx = Math.min(width - 1, Math.max(0, x));
            sum += input[y * width + cx];
          }
          for (let x = 0; x < width; x += 1) {
            temp2[y * width + x] = sum * invWindowSize + 0.5 | 0;
            const removeX = Math.max(0, x - radius);
            const addX = Math.min(width - 1, x + radius + 1);
            sum += input[y * width + addX] - input[y * width + removeX];
          }
        }
        for (let x = 0; x < width; x += 1) {
          let sum = 0;
          for (let y = -radius; y <= radius; y += 1) {
            const cy = Math.min(height - 1, Math.max(0, y));
            sum += temp2[cy * width + x];
          }
          for (let y = 0; y < height; y += 1) {
            output[y * width + x] = sum * invWindowSize + 0.5 | 0;
            const removeY = Math.max(0, y - radius);
            const addY = Math.min(height - 1, y + radius + 1);
            sum += temp2[addY * width + x] - temp2[removeY * width + x];
          }
        }
        return output;
      }
      const temp = new Uint8ClampedArray(input.length);
      for (let y = 0; y < height; y += 1) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        for (let x = -radius; x <= radius; x += 1) {
          const cx = Math.min(width - 1, Math.max(0, x));
          const idx = (y * width + cx) * 4;
          sumR += input[idx];
          sumG += input[idx + 1];
          sumB += input[idx + 2];
        }
        for (let x = 0; x < width; x += 1) {
          const idx = (y * width + x) * 4;
          temp[idx] = sumR * invWindowSize + 0.5 | 0;
          temp[idx + 1] = sumG * invWindowSize + 0.5 | 0;
          temp[idx + 2] = sumB * invWindowSize + 0.5 | 0;
          temp[idx + 3] = input[idx + 3];
          const removeX = Math.max(0, x - radius);
          const addX = Math.min(width - 1, x + radius + 1);
          const removeIdx = (y * width + removeX) * 4;
          const addIdx = (y * width + addX) * 4;
          sumR += input[addIdx] - input[removeIdx];
          sumG += input[addIdx + 1] - input[removeIdx + 1];
          sumB += input[addIdx + 2] - input[removeIdx + 2];
        }
      }
      for (let x = 0; x < width; x += 1) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        for (let y = -radius; y <= radius; y += 1) {
          const cy = Math.min(height - 1, Math.max(0, y));
          const idx = (cy * width + x) * 4;
          sumR += temp[idx];
          sumG += temp[idx + 1];
          sumB += temp[idx + 2];
        }
        for (let y = 0; y < height; y += 1) {
          const idx = (y * width + x) * 4;
          output[idx] = sumR * invWindowSize + 0.5 | 0;
          output[idx + 1] = sumG * invWindowSize + 0.5 | 0;
          output[idx + 2] = sumB * invWindowSize + 0.5 | 0;
          output[idx + 3] = temp[idx + 3];
          const removeY = Math.max(0, y - radius);
          const addY = Math.min(height - 1, y + radius + 1);
          const removeIdx = (removeY * width + x) * 4;
          const addIdx = (addY * width + x) * 4;
          sumR += temp[addIdx] - temp[removeIdx];
          sumG += temp[addIdx + 1] - temp[removeIdx + 1];
          sumB += temp[addIdx + 2] - temp[removeIdx + 2];
        }
      }
      return output;
    };
    function applyPixelTransformInPlace(transform) {
      return function(context, callback) {
        $.Filters._applyPixelTransformInPlace(context, transform);
        callback();
      };
    }
    function buildLuminance(data, width, height) {
      const length = width * height;
      const lum = $.Filters._ensureScratch(length);
      for (let i = 0, p = 0; p < length; i += 4, p += 1) {
        lum[p] = 77 * data[i] + 150 * data[i + 1] + 29 * data[i + 2] >> 8;
      }
      return lum;
    }
    function withImageData(context, handler) {
      const imgData = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
      const didChange = handler(imgData);
      if (didChange) {
        context.putImageData(imgData, 0, 0);
      }
    }
    function convolvePixels(originalPixels, outputPixels, width, height, kernel, kernelSize, kernelHalfSize) {
      const rowStride = width * 4;
      const interiorStartY = kernelHalfSize;
      const interiorEndY = height - kernelHalfSize;
      const interiorStartX = kernelHalfSize;
      const interiorEndX = width - kernelHalfSize;
      for (let y = interiorStartY; y < interiorEndY; y += 1) {
        const rowOffset = y * rowStride;
        for (let x = interiorStartX; x < interiorEndX; x += 1) {
          let r = 0;
          let g = 0;
          let b = 0;
          for (let j = 0; j < kernelSize; j += 1) {
            const kernelRowOffset = (y + j - kernelHalfSize) * rowStride;
            for (let i = 0; i < kernelSize; i += 1) {
              const offset = kernelRowOffset + (x + i - kernelHalfSize) * 4;
              const weight = kernel[j * kernelSize + i];
              r += originalPixels[offset] * weight;
              g += originalPixels[offset + 1] * weight;
              b += originalPixels[offset + 2] * weight;
            }
          }
          const outOffset = rowOffset + x * 4;
          outputPixels[outOffset] = r;
          outputPixels[outOffset + 1] = g;
          outputPixels[outOffset + 2] = b;
        }
      }
      for (let y = 0; y < height; y += 1) {
        const rowOffset = y * rowStride;
        const isInteriorY = y >= interiorStartY && y < interiorEndY;
        for (let x = 0; x < width; x += 1) {
          if (isInteriorY && x >= interiorStartX && x < interiorEndX) {
            continue;
          }
          let r = 0;
          let g = 0;
          let b = 0;
          for (let j = 0; j < kernelSize; j += 1) {
            const pixelY = y + j - kernelHalfSize;
            if (pixelY < 0 || pixelY >= height) {
              continue;
            }
            const kernelRowOffset = pixelY * rowStride;
            for (let i = 0; i < kernelSize; i += 1) {
              const pixelX = x + i - kernelHalfSize;
              if (pixelX >= 0 && pixelX < width) {
                const offset = kernelRowOffset + pixelX * 4;
                const weight = kernel[j * kernelSize + i];
                r += originalPixels[offset] * weight;
                g += originalPixels[offset + 1] * weight;
                b += originalPixels[offset + 2] * weight;
              }
            }
          }
          const outOffset = rowOffset + x * 4;
          outputPixels[outOffset] = r;
          outputPixels[outOffset + 1] = g;
          outputPixels[outOffset + 2] = b;
        }
      }
    }
    function morphPixels(originalPixels, outputPixels, width, height, kernelSize, kernelHalfSize, comparator) {
      const rowStride = width * 4;
      const interiorStartY = kernelHalfSize;
      const interiorEndY = height - kernelHalfSize;
      const interiorStartX = kernelHalfSize;
      const interiorEndX = width - kernelHalfSize;
      for (let y = interiorStartY; y < interiorEndY; y += 1) {
        const rowOffset = y * rowStride;
        for (let x = interiorStartX; x < interiorEndX; x += 1) {
          const centerOffset = rowOffset + x * 4;
          let r = originalPixels[centerOffset];
          let g = originalPixels[centerOffset + 1];
          let b = originalPixels[centerOffset + 2];
          for (let j = 0; j < kernelSize; j += 1) {
            const kernelRowOffset = (y + j - kernelHalfSize) * rowStride;
            for (let i = 0; i < kernelSize; i += 1) {
              const offset = kernelRowOffset + (x + i - kernelHalfSize) * 4;
              r = comparator(originalPixels[offset], r);
              g = comparator(originalPixels[offset + 1], g);
              b = comparator(originalPixels[offset + 2], b);
            }
          }
          outputPixels[centerOffset] = r;
          outputPixels[centerOffset + 1] = g;
          outputPixels[centerOffset + 2] = b;
        }
      }
      for (let y = 0; y < height; y += 1) {
        const rowOffset = y * rowStride;
        const isInteriorY = y >= interiorStartY && y < interiorEndY;
        for (let x = 0; x < width; x += 1) {
          if (isInteriorY && x >= interiorStartX && x < interiorEndX) {
            continue;
          }
          const centerOffset = rowOffset + x * 4;
          let r = originalPixels[centerOffset];
          let g = originalPixels[centerOffset + 1];
          let b = originalPixels[centerOffset + 2];
          for (let j = 0; j < kernelSize; j += 1) {
            const pixelY = y + j - kernelHalfSize;
            if (pixelY < 0 || pixelY >= height) {
              continue;
            }
            const kernelRowOffset = pixelY * rowStride;
            for (let i = 0; i < kernelSize; i += 1) {
              const pixelX = x + i - kernelHalfSize;
              if (pixelX >= 0 && pixelX < width) {
                const offset = kernelRowOffset + pixelX * 4;
                r = comparator(originalPixels[offset], r);
                g = comparator(originalPixels[offset + 1], g);
                b = comparator(originalPixels[offset + 2], b);
              }
            }
          }
          outputPixels[centerOffset] = r;
          outputPixels[centerOffset + 1] = g;
          outputPixels[centerOffset + 2] = b;
        }
      }
    }
    function dot3(a, b) {
      return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    }
    function normalize3(v) {
      const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
      return [v[0] / len, v[1] / len, v[2] / len];
    }
    function scaleMat3(m, s) {
      return [
        [m[0][0] * s, m[0][1] * s, m[0][2] * s],
        [m[1][0] * s, m[1][1] * s, m[1][2] * s],
        [m[2][0] * s, m[2][1] * s, m[2][2] * s]
      ];
    }
    function outer3(v) {
      return [
        [v[0] * v[0], v[0] * v[1], v[0] * v[2]],
        [v[1] * v[0], v[1] * v[1], v[1] * v[2]],
        [v[2] * v[0], v[2] * v[1], v[2] * v[2]]
      ];
    }
    function matVec3(m, v) {
      return [
        m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
        m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
        m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]
      ];
    }
    function matSub(a, b) {
      return [
        [a[0][0] - b[0][0], a[0][1] - b[0][1], a[0][2] - b[0][2]],
        [a[1][0] - b[1][0], a[1][1] - b[1][1], a[1][2] - b[1][2]],
        [a[2][0] - b[2][0], a[2][1] - b[2][1], a[2][2] - b[2][2]]
      ];
    }
    function powerIterEigen(m, iterations) {
      let v = normalize3([1, 1, 1]);
      for (let i = 0; i < iterations; i += 1) {
        v = normalize3(matVec3(m, v));
      }
      const mv = matVec3(m, v);
      const value = dot3(v, mv);
      return { vector: v, value };
    }
    function computePcaVectors(data) {
      const count = data.length / 4;
      let meanR = 0;
      let meanG = 0;
      let meanB = 0;
      for (let i = 0; i < data.length; i += 4) {
        meanR += data[i];
        meanG += data[i + 1];
        meanB += data[i + 2];
      }
      meanR /= count;
      meanG /= count;
      meanB /= count;
      let c00 = 0, c01 = 0, c02 = 0;
      let c11 = 0, c12 = 0;
      let c22 = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] - meanR;
        const g = data[i + 1] - meanG;
        const b = data[i + 2] - meanB;
        c00 += r * r;
        c01 += r * g;
        c02 += r * b;
        c11 += g * g;
        c12 += g * b;
        c22 += b * b;
      }
      const inv = 1 / Math.max(1, count - 1);
      const cov = [
        [c00 * inv, c01 * inv, c02 * inv],
        [c01 * inv, c11 * inv, c12 * inv],
        [c02 * inv, c12 * inv, c22 * inv]
      ];
      const eig1 = powerIterEigen(cov, 12);
      const deflated = matSub(cov, scaleMat3(outer3(eig1.vector), eig1.value));
      const eig2 = powerIterEigen(deflated, 12);
      const eig3 = normalize3([
        eig1.vector[1] * eig2.vector[2] - eig1.vector[2] * eig2.vector[1],
        eig1.vector[2] * eig2.vector[0] - eig1.vector[0] * eig2.vector[2],
        eig1.vector[0] * eig2.vector[1] - eig1.vector[1] * eig2.vector[0]
      ]);
      return { mean: [meanR, meanG, meanB], vectors: [eig1.vector, eig2.vector, eig3] };
    }
    function applyPcaColor(imgData, mode) {
      const data = imgData.data;
      const pca = computePcaVectors(data);
      const mean = pca.mean;
      const v1 = pca.vectors[0];
      const v2 = pca.vectors[1];
      const v3 = pca.vectors[2];
      let min1 = Infinity, max1 = -Infinity;
      let min2 = Infinity, max2 = -Infinity;
      let min3 = Infinity, max3 = -Infinity;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] - mean[0];
        const g = data[i + 1] - mean[1];
        const b = data[i + 2] - mean[2];
        const c1 = r * v1[0] + g * v1[1] + b * v1[2];
        const c2 = r * v2[0] + g * v2[1] + b * v2[2];
        const c3 = r * v3[0] + g * v3[1] + b * v3[2];
        if (c1 < min1) min1 = c1;
        if (c1 > max1) max1 = c1;
        if (c2 < min2) min2 = c2;
        if (c2 > max2) max2 = c2;
        if (c3 < min3) min3 = c3;
        if (c3 > max3) max3 = c3;
      }
      const range1 = max1 - min1 || 1;
      const range2 = max2 - min2 || 1;
      const range3 = max3 - min3 || 1;
      const toByte = (v, min, range) => clampByte((v - min) / range * 255);
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] - mean[0];
        const g = data[i + 1] - mean[1];
        const b = data[i + 2] - mean[2];
        const c1 = r * v1[0] + g * v1[1] + b * v1[2];
        const c2 = r * v2[0] + g * v2[1] + b * v2[2];
        const c3 = r * v3[0] + g * v3[1] + b * v3[2];
        if (mode === "pca1") {
          const v = toByte(c1, min1, range1);
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        } else if (mode === "pca2") {
          const v = toByte(c2, min2, range2);
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        } else if (mode === "pca3") {
          const v = toByte(c3, min3, range3);
          data[i] = v;
          data[i + 1] = v;
          data[i + 2] = v;
        } else {
          data[i] = toByte(c1, min1, range1);
          data[i + 1] = toByte(c2, min2, range2);
          data[i + 2] = toByte(c3, min3, range3);
        }
      }
    }
    $.Filters = {
      _scratch: null,
      _ensureScratch: function(length) {
        if (!this._scratch || this._scratch.length < length) {
          this._scratch = new Uint8ClampedArray(length);
        }
        return this._scratch;
      },
      _resetScratch: function() {
        this._scratch = null;
      },
      _applyPixelTransformInPlace: function(context, transform) {
        const imgData = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
        const pixels = imgData.data;
        const out = [0, 0, 0, 0];
        for (let i = 0, pxl = pixels.length; i < pxl; i += 4) {
          transform(pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3], out);
          pixels[i] = out[0];
          pixels[i + 1] = out[1];
          pixels[i + 2] = out[2];
          pixels[i + 3] = out[3];
        }
        context.putImageData(imgData, 0, 0);
      },
      _rgbToHSV: function(r, g, b) {
        let rr = r / 255;
        let gg = g / 255;
        let bb = b / 255;
        const maxValue = Math.max(rr, gg, bb);
        const minValue = Math.min(rr, gg, bb);
        const v = maxValue;
        const d = maxValue - minValue;
        const s = maxValue === 0 ? 0 : d / maxValue;
        let h = 0;
        if (maxValue !== minValue) {
          switch (maxValue) {
            case rr:
              h = (gg - bb) / d + (gg < bb ? 6 : 0);
              break;
            case gg:
              h = (bb - rr) / d + 2;
              break;
            default:
              h = (rr - gg) / d + 4;
          }
          h /= 6;
        }
        return { h, s, v };
      },
      _hsvToRGB: function(h, s, v) {
        let r = 0;
        let g = 0;
        let b = 0;
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (i % 6) {
          case 0:
            r = v;
            g = t;
            b = p;
            break;
          case 1:
            r = q;
            g = v;
            b = p;
            break;
          case 2:
            r = p;
            g = v;
            b = t;
            break;
          case 3:
            r = p;
            g = q;
            b = v;
            break;
          case 4:
            r = t;
            g = p;
            b = v;
            break;
          default:
            r = v;
            g = p;
            b = q;
        }
        return {
          r: Math.floor(r * 255),
          g: Math.floor(g * 255),
          b: Math.floor(b * 255)
        };
      },
      THRESHOLDING: function(threshold) {
        if (threshold < 0 || threshold > 255) {
          throw new Error("Threshold must be between 0 and 255.");
        }
        return applyPixelTransformInPlace((r, g, b, _a, out) => {
          const v = 54 * r + 183 * g + 19 * b >> 8 >= threshold ? 255 : 0;
          out[0] = v;
          out[1] = v;
          out[2] = v;
          out[3] = 255;
        });
      },
      SATURATION: function(adjustment) {
        const adj = adjustment * -0.01;
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          const maxValue = Math.max(r, g, b);
          out[0] = r !== maxValue ? r + (maxValue - r) * adj : r;
          out[1] = g !== maxValue ? g + (maxValue - g) * adj : g;
          out[2] = b !== maxValue ? b + (maxValue - b) * adj : b;
          out[3] = a;
        });
      },
      VIBRANCE: function(adjustment) {
        const adj = adjustment * -1;
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          const maxValue = Math.max(r, g, b);
          const avg = (r + g + b) / 3;
          const amt = Math.abs(maxValue - avg) * 2 / 255 * adj / 100;
          out[0] = r !== maxValue ? r + (maxValue - r) * amt : r;
          out[1] = g !== maxValue ? g + (maxValue - g) * amt : g;
          out[2] = b !== maxValue ? b + (maxValue - b) * amt : b;
          out[3] = a;
        });
      },
      HUE: function(adjustment) {
        const angle = Math.abs(adjustment) / 100 * 2 * Math.PI;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const oneThird = 1 / 3;
        const sqrt1_3 = Math.sqrt(oneThird);
        const m00 = cosA + (1 - cosA) * oneThird;
        const m01 = oneThird * (1 - cosA) - sqrt1_3 * sinA;
        const m02 = oneThird * (1 - cosA) + sqrt1_3 * sinA;
        const m10 = oneThird * (1 - cosA) + sqrt1_3 * sinA;
        const m11 = cosA + (1 - cosA) * oneThird;
        const m12 = oneThird * (1 - cosA) - sqrt1_3 * sinA;
        const m20 = oneThird * (1 - cosA) - sqrt1_3 * sinA;
        const m21 = oneThird * (1 - cosA) + sqrt1_3 * sinA;
        const m22 = cosA + (1 - cosA) * oneThird;
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = clampByte(m00 * r + m01 * g + m02 * b);
          out[1] = clampByte(m10 * r + m11 * g + m12 * b);
          out[2] = clampByte(m20 * r + m21 * g + m22 * b);
          out[3] = a;
        });
      },
      BRIGHTNESS: function(adjustment) {
        if (adjustment < -255 || adjustment > 255) {
          throw new Error("Brightness adjustment must be between -255 and 255.");
        }
        const precomputedBrightness = [];
        for (let i = 0; i < 256; i += 1) {
          precomputedBrightness[i] = i + adjustment;
        }
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = precomputedBrightness[r];
          out[1] = precomputedBrightness[g];
          out[2] = precomputedBrightness[b];
          out[3] = a;
        });
      },
      CC_RED: function(adjustment) {
        const adj = adjustment / 100;
        const absAdj = Math.abs(adj);
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = adj > 0 ? r + (255 - r) * adj : r - r * absAdj;
          out[1] = g;
          out[2] = b;
          out[3] = a;
        });
      },
      CC_GREEN: function(adjustment) {
        const adj = adjustment / 100;
        const absAdj = Math.abs(adj);
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = r;
          out[1] = adj > 0 ? g + (255 - g) * adj : g - g * absAdj;
          out[2] = b;
          out[3] = a;
        });
      },
      CC_BLUE: function(adjustment) {
        const adj = adjustment / 100;
        const absAdj = Math.abs(adj);
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = r;
          out[1] = g;
          out[2] = adj > 0 ? b + (255 - b) * adj : b - b * absAdj;
          out[3] = a;
        });
      },
      CONTRAST: function(adjustment) {
        if (adjustment < 0) {
          throw new Error("Contrast adjustment must be positive.");
        }
        const precomputedContrast = [];
        for (let i = 0; i < 256; i += 1) {
          precomputedContrast[i] = i * adjustment;
        }
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = precomputedContrast[r];
          out[1] = precomputedContrast[g];
          out[2] = precomputedContrast[b];
          out[3] = a;
        });
      },
      GAMMA: function(adjustment) {
        if (adjustment < 0) {
          throw new Error("Gamma adjustment must be positive.");
        }
        const precomputedGamma = [];
        for (let i = 0; i < 256; i += 1) {
          precomputedGamma[i] = Math.pow(i / 255, adjustment) * 255;
        }
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = precomputedGamma[r];
          out[1] = precomputedGamma[g];
          out[2] = precomputedGamma[b];
          out[3] = a;
        });
      },
      GREYSCALE: function() {
        return applyPixelTransformInPlace((r, g, b, _a, out) => {
          const val = 77 * r + 150 * g + 29 * b >> 8;
          out[0] = val;
          out[1] = val;
          out[2] = val;
          out[3] = 255;
        });
      },
      INVERT: function() {
        const precomputedInvert = [];
        for (let i = 0; i < 256; i += 1) {
          precomputedInvert[i] = 255 - i;
        }
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          out[0] = precomputedInvert[r];
          out[1] = precomputedInvert[g];
          out[2] = precomputedInvert[b];
          out[3] = a;
        });
      },
      MORPHOLOGICAL_OPERATION: function(kernelSize, comparator) {
        if (kernelSize % 2 === 0) {
          throw new Error("The kernel size must be an odd number.");
        }
        const kernelHalfSize = Math.floor(kernelSize / 2);
        if (!comparator) {
          throw new Error("A comparator must be defined.");
        }
        return function(context, callback) {
          withImageData(context, (imgData) => {
            const width = imgData.width;
            const height = imgData.height;
            const originalPixels = $.Filters._ensureScratch(imgData.data.length);
            originalPixels.set(imgData.data);
            morphPixels(
              originalPixels,
              imgData.data,
              width,
              height,
              kernelSize,
              kernelHalfSize,
              comparator
            );
            return true;
          });
          callback();
        };
      },
      CONVOLUTION: function(kernel) {
        if (!Array.isArray(kernel)) {
          throw new Error("The kernel must be an array.");
        }
        const kernelSize = Math.sqrt(kernel.length);
        if ((kernelSize + 1) % 2 !== 0) {
          throw new Error("The kernel must be a square matrix with odd width and height.");
        }
        const kernelHalfSize = (kernelSize - 1) / 2;
        return function(context, callback) {
          withImageData(context, (imgData) => {
            const width = imgData.width;
            const height = imgData.height;
            const originalPixels = $.Filters._ensureScratch(imgData.data.length);
            originalPixels.set(imgData.data);
            convolvePixels(
              originalPixels,
              imgData.data,
              width,
              height,
              kernel,
              kernelSize,
              kernelHalfSize
            );
            return true;
          });
          callback();
        };
      },
      COLORMAP: function(cmap, ctr) {
        const resampledCmap = cmap.slice(0);
        const diff = 255 - ctr;
        for (let i = 0; i < 256; i += 1) {
          let position = 0;
          if (i > ctr) {
            position = Math.min((i - ctr) / diff * 128 + 128, 255) | 0;
          } else {
            position = Math.max(0, i / (ctr / 128)) | 0;
          }
          resampledCmap[i] = cmap[position];
        }
        return applyPixelTransformInPlace((r, g, b, _a, out) => {
          const v = (r + g + b) / 3 | 0;
          const c = resampledCmap[v];
          out[0] = c[0];
          out[1] = c[1];
          out[2] = c[2];
          out[3] = 255;
        });
      },
      COLORMAP_PRESET: function(preset) {
        return getColormap(preset || "");
      },
      CONVOLUTION_PRESET: function(preset) {
        const normalized = (preset || "").toLowerCase();
        switch (normalized) {
          case "sharpen":
            return [
              0,
              -1,
              0,
              -1,
              5,
              -1,
              0,
              -1,
              0
            ];
          case "blur":
            return [
              1 / 9,
              1 / 9,
              1 / 9,
              1 / 9,
              1 / 9,
              1 / 9,
              1 / 9,
              1 / 9,
              1 / 9
            ];
          case "edge":
            return [
              -1,
              -1,
              -1,
              -1,
              8,
              -1,
              -1,
              -1,
              -1
            ];
          case "emboss":
            return [
              -2,
              -1,
              0,
              -1,
              1,
              1,
              0,
              1,
              2
            ];
          default:
            return null;
        }
      },
      PSEUDOCOLOR: function(mode, red, green, blue) {
        const normalized = (mode || "").toLowerCase();
        const rWeight = red === void 0 ? 1 : red;
        const gWeight = green === void 0 ? 1 : green;
        const bWeight = blue === void 0 ? 1 : blue;
        const applyWeightsInPlace = (c0, c1, c2, out) => {
          out[0] = clampByte(c0 * rWeight);
          out[1] = clampByte(c1 * gWeight);
          out[2] = clampByte(c2 * bWeight);
        };
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          switch (normalized) {
            case "rg": {
              const v = clampByte(128 + (r - g));
              applyWeightsInPlace(v, 255 - v, (r + g) / 2, out);
              out[3] = a;
              return;
            }
            case "gb": {
              const v = clampByte(128 + (g - b));
              applyWeightsInPlace((g + b) / 2, v, 255 - v, out);
              out[3] = a;
              return;
            }
            case "rb": {
              const v = clampByte(128 + (r - b));
              applyWeightsInPlace(v, (r + b) / 2, 255 - v, out);
              out[3] = a;
              return;
            }
            case "luma": {
              const v = clampByte(luma);
              applyWeightsInPlace(v, 255 - v, v, out);
              out[3] = a;
              return;
            }
            case "cmy": {
              applyWeightsInPlace(255 - r, 255 - g, 255 - b, out);
              out[3] = a;
              return;
            }
            case "heat": {
              const v = clampByte(luma);
              const t = v / 255;
              applyWeightsInPlace(
                clampByte(255 * Math.min(1, t * 3)),
                clampByte(255 * Math.min(1, Math.max(0, (t - 0.33) * 3))),
                clampByte(255 * Math.min(1, Math.max(0, (t - 0.66) * 3))),
                out
              );
              out[3] = a;
              return;
            }
            case "pca1": {
              const v = clampByte(0.6 * r + 0.3 * g + 0.1 * b);
              applyWeightsInPlace(v, 255 - v, v, out);
              out[3] = a;
              return;
            }
            case "pca2": {
              const v = clampByte(0.5 * r - 0.2 * g - 0.3 * b + 128);
              applyWeightsInPlace(v, 255 - v, 255 - v, out);
              out[3] = a;
              return;
            }
            case "pca3": {
              const v = clampByte(0.2 * r + 0.6 * g - 0.8 * b + 128);
              applyWeightsInPlace(255 - v, v, 255 - v, out);
              out[3] = a;
              return;
            }
            default: {
              applyWeightsInPlace(r, g, b, out);
              out[3] = a;
            }
          }
        });
      },
      COLOR_REPLACE: function(source, target, tolerance, blend, preserveLum) {
        const src = hexToRgb(source);
        const dst = hexToRgb(target);
        if (!src || !dst) {
          return function(_, callback) {
            callback();
          };
        }
        const tol = Math.max(0, Math.min(255, tolerance === void 0 ? 0 : tolerance));
        const strength = Math.max(0, Math.min(1, blend === void 0 ? 1 : blend));
        const targetHsv = $.Filters._rgbToHSV(dst[0], dst[1], dst[2]);
        return applyPixelTransformInPlace((r, g, b, a, out) => {
          const dr = r - src[0];
          const dg = g - src[1];
          const db = b - src[2];
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          let weight = 0;
          if (tol <= 0) {
            weight = dist === 0 ? 1 : 0;
          } else {
            weight = 1 - Math.min(1, dist / tol);
          }
          weight *= strength;
          if (weight <= 0) {
            out[0] = r;
            out[1] = g;
            out[2] = b;
            out[3] = a;
            return;
          }
          let tr = dst[0];
          let tg = dst[1];
          let tb = dst[2];
          if (preserveLum) {
            const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
            const rgb = $.Filters._hsvToRGB(targetHsv.h, targetHsv.s, luma);
            tr = rgb.r;
            tg = rgb.g;
            tb = rgb.b;
          }
          out[0] = clampByte(r + (tr - r) * weight);
          out[1] = clampByte(g + (tg - g) * weight);
          out[2] = clampByte(b + (tb - b) * weight);
          out[3] = a;
        });
      },
      PCA_COLOR: function(mode) {
        const normalized = (mode || "").toLowerCase();
        return function(context, callback) {
          withImageData(context, (imgData) => {
            applyPcaColor(imgData, normalized);
            return true;
          });
          callback();
        };
      },
      BACKGROUND_NORMALIZE: function(strength) {
        const amount = Math.max(0, Math.min(2, strength || 0));
        return function(context, callback) {
          if (amount === 0) {
            callback();
            return;
          }
          withImageData(context, (imgData) => {
            const width = imgData.width;
            const height = imgData.height;
            if (!width || !height) {
              return false;
            }
            const data = imgData.data;
            const lum = buildLuminance(data, width, height);
            const blurred = boxBlur(lum, width, height, 6, true);
            for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
              const normalized = clampByte((lum[p] - blurred[p]) * amount + 128);
              data[i] = normalized;
              data[i + 1] = normalized;
              data[i + 2] = normalized;
            }
            return true;
          });
          callback();
        };
      },
      UNSHARP_MASK: function(amount) {
        const strength = Math.max(0, Math.min(3, amount || 0));
        return function(context, callback) {
          if (strength === 0) {
            callback();
            return;
          }
          withImageData(context, (imgData) => {
            const width = imgData.width;
            const height = imgData.height;
            if (!width || !height) {
              return false;
            }
            const blurred = boxBlur(imgData.data, width, height, 2);
            const data = imgData.data;
            for (let i = 0; i < data.length; i += 4) {
              data[i] = clampByte(data[i] + strength * (data[i] - blurred[i]));
              data[i + 1] = clampByte(data[i + 1] + strength * (data[i + 1] - blurred[i + 1]));
              data[i + 2] = clampByte(data[i + 2] + strength * (data[i + 2] - blurred[i + 2]));
            }
            return true;
          });
          callback();
        };
      },
      ADAPTIVE_THRESHOLD: function(windowSize, offset) {
        let size = windowSize || 15;
        if (size % 2 === 0) {
          size += 1;
        }
        size = Math.max(3, Math.min(51, size));
        const bias = Math.max(-50, Math.min(50, offset || 0));
        return function(context, callback) {
          withImageData(context, (imgData) => {
            const width = imgData.width;
            const height = imgData.height;
            if (!width || !height) {
              return false;
            }
            const data = imgData.data;
            const lum = buildLuminance(data, width, height);
            const mean = boxBlur(lum, width, height, Math.floor(size / 2), true);
            for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
              const value = lum[p] > mean[p] + bias ? 255 : 0;
              data[i] = value;
              data[i + 1] = value;
              data[i + 2] = value;
            }
            return true;
          });
          callback();
        };
      }
    };
  })();

  // src/viewer-element.ts
  var ZOOM_IN_FACTOR = 1.6;
  var ZOOM_OUT_FACTOR = 1 / ZOOM_IN_FACTOR;
  var OsdViewer = class extends HTMLElement {
    constructor() {
      super();
      this.container = null;
      this.viewer = null;
      this.loadToken = 0;
      this.tileSources = [];
      this.pageAspects = [];
      this.pageOffsets = [];
      this.pageHeights = [];
      this.pageRowHeights = [];
      this.pageXOffsets = [];
      this.layoutMode = "single";
      this.viewingDirection = "ltr";
      this.hasFitFirstPage = false;
      this.loadedIndexes = /* @__PURE__ */ new Set();
      this.loadingIndexes = /* @__PURE__ */ new Set();
      this.loadedItems = /* @__PURE__ */ new Map();
      this.targetIndex = null;
      this.scrollPlaneItem = null;
      this.isViewportInitialized = false;
      this.lastReportedIndex = null;
      this.lastReportedZoom = null;
      this.loadingTimer = null;
      this.isLoading = false;
      this.isClamping = false;
      this.suppressPageChange = true;
      this.suppressZoomChange = true;
      this.handleWheelBound = this.handleWheel.bind(this);
      this.handleDoubleClickBound = this.handleDoubleClick.bind(this);
      this.handleViewportChangeBound = this.handleViewportChange.bind(this);
    }
    connectedCallback() {
      this.style.display = "block";
      if (!this.container) {
        this.container = document.createElement("div");
        this.container.className = "osd-container";
        this.container.style.width = "100%";
        this.container.style.height = "100%";
        this.container.addEventListener(
          "wheel",
          this.handleWheelBound,
          { passive: false, capture: true }
        );
        this.container.addEventListener("dblclick", this.handleDoubleClickBound);
        this.appendChild(this.container);
      }
      this.syncViewer();
    }
    disconnectedCallback() {
      if (this.loadingTimer !== null) {
        window.clearTimeout(this.loadingTimer);
        this.loadingTimer = null;
      }
      if (this.container) {
        this.container.removeEventListener("wheel", this.handleWheelBound);
        this.container.removeEventListener("dblclick", this.handleDoubleClickBound);
      }
      if (this.viewer) {
        this.viewer.destroy();
        this.viewer = null;
      }
    }
    syncViewer() {
      const hasOsd = Boolean(window.OpenSeadragon);
      if (!hasOsd || !this.container) {
        return;
      }
      if (!this.viewer) {
        const options = {
          element: this.container,
          animationTime: 0.8,
          showNavigationControl: false,
          preserveViewport: true,
          visibilityRatio: 0,
          constrainDuringPan: false,
          minZoomLevel: 0.1,
          minZoomImageRatio: 0.1,
          maxZoomPixelRatio: 2,
          defaultZoomLevel: 0,
          sequenceMode: false,
          zoomPerScroll: 1,
          crossOriginPolicy: "Anonymous",
          loadTilesWithAjax: true,
          ajaxWithCredentials: false,
          gestureSettingsTrackpad: {
            pinchToZoom: true,
            scrollToZoom: false,
            flickEnabled: true,
            dragToPan: true
          },
          gestureSettingsMouse: {
            scrollToZoom: false,
            clickToZoom: false,
            dblClickToZoom: false,
            dragToPan: true
          },
          gestureSettingsTouch: { pinchToZoom: false, dragToPan: true }
        };
        this.viewer = OpenSeadragon(options);
        const viewer = this.viewer;
        if (!viewer) {
          return;
        }
        viewer.addHandler("pan", this.handleViewportChangeBound);
        viewer.addHandler("zoom", this.handleViewportChangeBound);
      }
    }
    setLayoutMode(mode) {
      const nextMode = mode === "spread" || mode === "spread-shift" ? mode : "single";
      this.applyLayoutChange({ mode: nextMode });
    }
    setViewingDirection(direction) {
      const nextDirection = direction === "rtl" ? "rtl" : "ltr";
      this.applyLayoutChange({ direction: nextDirection });
    }
    setLayoutConfig(mode, direction) {
      const nextMode = mode === "spread" || mode === "spread-shift" ? mode : "single";
      const nextDirection = direction === "rtl" ? "rtl" : "ltr";
      this.applyLayoutChange({ mode: nextMode, direction: nextDirection });
    }
    setTileSources(tileSources) {
      if (!Array.isArray(tileSources) || tileSources.length === 0) {
        return;
      }
      this.syncViewer();
      this.resetTileSources(tileSources);
    }
    resetTileSources(tileSources) {
      if (!this.viewer) {
        return;
      }
      this.viewer.world.removeAll();
      this.loadToken += 1;
      this.tileSources = tileSources;
      this.hasFitFirstPage = false;
      this.isViewportInitialized = false;
      this.loadedIndexes.clear();
      this.loadingIndexes.clear();
      this.loadedItems.clear();
      this.targetIndex = null;
      this.clearScrollPlane();
      this.buildOffsets();
      this.ensureScrollPlane();
      this.resetLoadingState();
      this.suppressPageChange = true;
      this.suppressZoomChange = true;
      this.maybeLoadMore();
    }
    handleViewportChange() {
      var _a;
      if (this.isClamping) {
        return;
      }
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      this.maybeLoadMore(viewport);
      this.maybeEmitPageChange(viewport);
      this.maybeEmitZoomChange(viewport);
      this.clampTop(viewport);
      this.clampBottom(viewport);
    }
    maybeLoadMore(viewport) {
      var _a;
      if (this.tileSources.length === 0) {
        return;
      }
      const vp = viewport != null ? viewport : (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!vp) {
        return;
      }
      const bounds = vp.getBounds(true);
      const buffer = bounds.height * 1.5;
      const viewTop = Math.max(0, bounds.y - buffer);
      const viewBottom = bounds.y + bounds.height + buffer;
      const range = this.indicesForRange(viewTop, viewBottom);
      if (!range) {
        return;
      }
      const start = range[0];
      const end = range[1];
      let index = start;
      while (index <= end) {
        this.ensurePageLoaded(index);
        index += 1;
      }
      if (this.targetIndex !== null) {
        this.ensurePageLoaded(this.targetIndex);
      }
    }
    ensurePageLoaded(index) {
      if (index < 0 || index >= this.tileSources.length || index >= this.pageOffsets.length) {
        return;
      }
      if (this.loadedIndexes.has(index) || this.loadingIndexes.has(index)) {
        return;
      }
      this.loadTile(index);
    }
    loadTile(index) {
      if (!this.viewer) {
        return;
      }
      const token = this.loadToken;
      const tileSource = this.tileSources[index];
      this.loadingIndexes.add(index);
      this.updateLoadingState();
      const yOffset = this.pageOffsets[index] || 0;
      const xOffset = this.pageXOffsets[index] || 0;
      const height = this.pageHeights[index] || 1;
      this.viewer.addTiledImage({
        tileSource,
        x: xOffset,
        y: yOffset,
        width: 1,
        success: (event) => {
          if (token !== this.loadToken) {
            return;
          }
          const item = event.item;
          item.setPosition(new OpenSeadragon.Point(xOffset, yOffset), true);
          item.setWidth(1, true);
          item.setHeight(height, true);
          this.loadedIndexes.add(index);
          this.loadedItems.set(index, item);
          this.loadingIndexes.delete(index);
          this.updateLoadingState();
          if (!this.hasFitFirstPage) {
            this.hasFitFirstPage = true;
            const viewer = this.viewer;
            if (!viewer || !viewer.viewport) {
              return;
            }
            const bounds = this.isSpreadMode() ? this.getRowBounds(index) : item.getBounds();
            viewer.viewport.fitBounds(bounds, true);
            viewer.viewport.zoomBy(0.95, viewer.viewport.getCenter(true), true);
            viewer.viewport.applyConstraints();
            this.alignTopAfterFit();
            this.isViewportInitialized = true;
            this.lockHorizontalPan();
            this.recenterAfterFit();
            this.flushInitialPageChange();
            this.flushInitialZoomChange();
          }
          if (this.targetIndex === index) {
            this.targetIndex = null;
          }
          this.maybeLoadMore();
        },
        error: () => {
          if (token !== this.loadToken) {
            return;
          }
          this.loadingIndexes.delete(index);
          this.updateLoadingState();
          this.maybeLoadMore();
        }
      });
    }
    setPageAspects(aspects) {
      if (!Array.isArray(aspects)) {
        return;
      }
      this.pageAspects = aspects.filter((value) => value > 0);
      this.buildOffsets();
      this.updateLoadedItemPositions();
      this.ensureScrollPlane();
      this.maybeLoadMore();
    }
    buildOffsets() {
      const count = this.tileSources.length > 0 ? this.tileSources.length : this.pageAspects.length;
      this.pageOffsets = new Array(count);
      this.pageHeights = new Array(count);
      this.pageRowHeights = new Array(count);
      this.pageXOffsets = new Array(count);
      if (this.isSpreadMode()) {
        this.buildSpreadOffsets(count);
      } else {
        this.buildSingleOffsets(count);
      }
    }
    buildSingleOffsets(count) {
      const gap = 0.03;
      let current = 0;
      let fallback = this.pageAspects[0] || 1;
      for (let index = 0; index < count; index += 1) {
        const height = this.pageAspects[index] || fallback;
        fallback = height;
        this.pageOffsets[index] = current;
        this.pageHeights[index] = height;
        this.pageRowHeights[index] = height;
        this.pageXOffsets[index] = 0;
        current += height + gap;
      }
    }
    buildSpreadOffsets(count) {
      const gap = 0.03;
      const isRtl = this.viewingDirection === "rtl";
      let current = 0;
      let index = 0;
      let fallback = this.pageAspects[0] || 1;
      if (this.layoutMode === "spread-shift" && count > 0) {
        const height = this.pageAspects[0] || fallback;
        fallback = height;
        this.pageOffsets[0] = current;
        this.pageHeights[0] = height;
        this.pageRowHeights[0] = height;
        this.pageXOffsets[0] = isRtl ? 0 : 1;
        current += height + gap;
        index = 1;
      }
      while (index < count) {
        const leftHeight = this.pageAspects[index] || fallback;
        const rightIndex = index + 1;
        const rightHeight = rightIndex < count ? this.pageAspects[rightIndex] || leftHeight : leftHeight;
        fallback = rightHeight;
        const rowHeight = Math.max(leftHeight, rightHeight);
        this.pageOffsets[index] = current;
        this.pageHeights[index] = leftHeight;
        this.pageRowHeights[index] = rowHeight;
        this.pageXOffsets[index] = isRtl ? 1 : 0;
        if (rightIndex < count) {
          this.pageOffsets[rightIndex] = current;
          this.pageHeights[rightIndex] = rightHeight;
          this.pageRowHeights[rightIndex] = rowHeight;
          this.pageXOffsets[rightIndex] = isRtl ? 0 : 1;
        }
        current += rowHeight + gap;
        index += 2;
      }
    }
    updateLoadedItemPositions() {
      if (!this.viewer) {
        return;
      }
      this.loadedItems.forEach((item, index) => {
        const yOffset = this.pageOffsets[index];
        const height = this.pageHeights[index];
        const xOffset = this.pageXOffsets[index];
        item.setPosition(new OpenSeadragon.Point(xOffset, yOffset), true);
        item.setWidth(1, true);
        item.setHeight(height, true);
      });
    }
    ensureScrollPlane() {
      if (!this.viewer || this.pageOffsets.length === 0) {
        return;
      }
      const lastIndex = this.pageOffsets.length - 1;
      const totalHeight = this.pageOffsets[lastIndex] + (this.pageRowHeights[lastIndex] || 1);
      const layoutWidth = this.isSpreadMode() ? 2 : 1;
      if (this.scrollPlaneItem) {
        this.scrollPlaneItem.setPosition(new OpenSeadragon.Point(0, 0), true);
        this.scrollPlaneItem.setWidth(layoutWidth, true);
        this.scrollPlaneItem.setHeight(totalHeight, true);
        return;
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="100%" height="100%" fill="transparent"/></svg>`;
      const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      this.viewer.addTiledImage({
        tileSource: { type: "image", url },
        x: 0,
        y: 0,
        width: layoutWidth,
        success: (event) => {
          const item = event.item;
          item.setOpacity(0);
          item.setPosition(new OpenSeadragon.Point(0, 0), true);
          item.setWidth(layoutWidth, true);
          item.setHeight(totalHeight, true);
          this.scrollPlaneItem = item;
        }
      });
    }
    clearScrollPlane() {
      if (!this.viewer || !this.scrollPlaneItem) {
        return;
      }
      this.viewer.world.removeItem(this.scrollPlaneItem);
      this.scrollPlaneItem = null;
    }
    indicesForRange(start, end) {
      if (this.pageOffsets.length === 0) {
        return null;
      }
      const startIndex = this.findIndexForOffset(start);
      const endIndex = this.getRowEndIndex(this.findIndexForOffset(end));
      return [startIndex, endIndex];
    }
    findIndexForOffset(offset) {
      let low = 0;
      let high = this.pageOffsets.length - 1;
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const midOffset = this.pageOffsets[mid];
        const midHeight = this.pageRowHeights[mid] || this.pageHeights[mid] || 1;
        if (offset < midOffset) {
          high = mid - 1;
        } else if (offset > midOffset + midHeight) {
          low = mid + 1;
        } else {
          return this.getRowStartIndex(mid);
        }
      }
      if (low >= this.pageOffsets.length) {
        return this.pageOffsets.length - 1;
      }
      const clamped = Math.max(0, low);
      return this.getRowStartIndex(clamped);
    }
    scrollToOffset(offset) {
      var _a;
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const bounds = viewport.getBounds(true);
      const width = this.isSpreadMode() ? 2 : 1;
      const rect = new OpenSeadragon.Rect(0, offset, width, bounds.height);
      viewport.fitBounds(rect, true);
    }
    scrollToIndex(index) {
      if (index < 0 || index >= this.tileSources.length || index >= this.pageOffsets.length) {
        return;
      }
      const offset = this.pageOffsets[index];
      this.scrollToOffset(offset);
      this.targetIndex = index;
      this.ensurePageLoaded(index);
      this.lastReportedIndex = index;
      this.emitCustomEvent("diva-page-change", { index });
    }
    setZoomLevel(zoom) {
      var _a;
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const center = viewport.getCenter(true);
      viewport.zoomTo(zoom, center, false);
      viewport.applyConstraints();
    }
    zoomBy(factor) {
      var _a;
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const center = viewport.getCenter(true);
      viewport.zoomBy(factor, center, false);
      viewport.applyConstraints();
    }
    handleDoubleClick(event) {
      var _a;
      event.preventDefault();
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const zoomBy = event.shiftKey ? ZOOM_OUT_FACTOR : ZOOM_IN_FACTOR;
      const webPoint = new OpenSeadragon.Point(event.clientX, event.clientY);
      const viewportPoint = viewport.pointFromPixel(webPoint);
      const nextZoom = viewport.getZoom() * zoomBy;
      viewport.zoomTo(nextZoom, viewportPoint, false);
      viewport.applyConstraints();
    }
    handleWheel(event) {
      var _a;
      if (!this.container) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation == "function") {
        event.stopImmediatePropagation();
      }
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const rect = this.container.getBoundingClientRect();
      const deltaY = event.deltaY || 0;
      const speed = 0.75;
      const panY = rect.height > 0 ? deltaY / rect.height * speed : 0;
      const center = viewport.getCenter(true);
      const nextCenter = new OpenSeadragon.Point(this.getCenterX(), center.y + panY);
      viewport.panTo(nextCenter, true);
      this.recenterBoundsX();
      this.clampTop();
      this.clampBottom();
      this.maybeEmitPageChange();
    }
    lockHorizontalPan() {
      var _a;
      if (!this.isViewportInitialized) {
        return;
      }
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const center = viewport.getCenter(true);
      viewport.panTo(new OpenSeadragon.Point(this.getCenterX(), center.y), true);
      viewport.applyConstraints();
    }
    recenterAfterFit() {
      if (!this.viewer) {
        return;
      }
      const handler = () => {
        if (this.viewer) {
          this.viewer.removeHandler("animation-finish", handler);
        }
        this.recenterBoundsX();
      };
      if (typeof this.viewer.addOnceHandler == "function") {
        this.viewer.addOnceHandler("animation-finish", handler);
      } else {
        this.viewer.addHandler("animation-finish", handler);
      }
    }
    recenterBoundsX() {
      var _a;
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const center = viewport.getCenter(true);
      const targetX = this.getCenterX();
      if (Math.abs(center.x - targetX) < 5e-4) {
        return;
      }
      viewport.panTo(new OpenSeadragon.Point(targetX, center.y), true);
      viewport.applyConstraints();
    }
    clampTop(viewport) {
      var _a;
      const vp = viewport != null ? viewport : (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!vp) {
        return;
      }
      const bounds = vp.getBounds(true);
      if (bounds.y >= 0) {
        return;
      }
      const clampedCenterY = bounds.height / 2;
      this.isClamping = true;
      vp.panTo(new OpenSeadragon.Point(this.getCenterX(), clampedCenterY), true);
      vp.applyConstraints();
      this.isClamping = false;
    }
    clampBottom(viewport) {
      var _a, _b;
      const vp = viewport != null ? viewport : (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!vp) {
        return;
      }
      if (this.pageOffsets.length === 0) {
        return;
      }
      const lastIndex = this.pageOffsets.length - 1;
      const totalHeight = this.pageOffsets[lastIndex] + (this.pageRowHeights[lastIndex] || 1);
      const bounds = vp.getBounds(true);
      const containerHeight = ((_b = this.container) == null ? void 0 : _b.getBoundingClientRect().height) || 1;
      const paddingViewport = 20 / containerHeight * bounds.height;
      const maxBottom = totalHeight + paddingViewport;
      const bottomEdge = bounds.y + bounds.height;
      if (bottomEdge <= maxBottom) {
        return;
      }
      const clampedCenterY = maxBottom - bounds.height / 2;
      this.isClamping = true;
      vp.panTo(new OpenSeadragon.Point(this.getCenterX(), clampedCenterY), true);
      vp.applyConstraints();
      this.isClamping = false;
    }
    maybeEmitPageChange(viewport) {
      var _a;
      if (this.suppressPageChange) {
        return;
      }
      if (this.pageOffsets.length == 0) {
        return;
      }
      const vp = viewport != null ? viewport : (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!vp) {
        return;
      }
      const center = vp.getCenter(true);
      const index = this.findIndexForOffset(center.y);
      if (this.lastReportedIndex == index) {
        return;
      }
      this.lastReportedIndex = index;
      this.emitCustomEvent("diva-page-change", { index });
    }
    flushInitialPageChange() {
      if (this.pageOffsets.length == 0) {
        this.suppressPageChange = false;
        return;
      }
      if (!this.viewer || !this.viewer.viewport) {
        return;
      }
      const center = this.viewer.viewport.getCenter(true);
      const index = this.findIndexForOffset(center.y);
      this.lastReportedIndex = index;
      this.suppressPageChange = false;
      this.emitCustomEvent("diva-page-change", { index });
    }
    maybeEmitZoomChange(viewport) {
      var _a;
      if (this.suppressZoomChange) {
        return;
      }
      const vp = viewport != null ? viewport : (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!vp) {
        return;
      }
      const zoom = vp.getZoom(true);
      if (this.lastReportedZoom !== null && Math.abs(this.lastReportedZoom - zoom) < 1e-4) {
        return;
      }
      this.lastReportedZoom = zoom;
      this.emitCustomEvent("diva-zoom-change", { zoom });
    }
    flushInitialZoomChange() {
      var _a;
      const viewport = (_a = this.viewer) == null ? void 0 : _a.viewport;
      if (!viewport) {
        return;
      }
      const zoom = viewport.getZoom(true);
      this.lastReportedZoom = zoom;
      this.suppressZoomChange = false;
      this.emitCustomEvent("diva-zoom-change", { zoom });
    }
    alignTopAfterFit() {
      if (!this.viewer) {
        return;
      }
      const viewport = this.viewer.viewport;
      if (!viewport) {
        return;
      }
      const bounds = viewport.getBounds(true);
      if (bounds.y <= 0) {
        return;
      }
      const center = viewport.getCenter(true);
      viewport.panTo(new OpenSeadragon.Point(center.x, bounds.height / 2), true);
      viewport.applyConstraints();
    }
    resetLoadingState() {
      if (this.loadingTimer !== null) {
        window.clearTimeout(this.loadingTimer);
        this.loadingTimer = null;
      }
      this.isLoading = false;
      this.emitCustomEvent("diva-loading-change", { loading: false });
    }
    updateLoadingState() {
      const shouldLoad = this.loadingIndexes.size > 0;
      if (shouldLoad) {
        if (this.isLoading || this.loadingTimer !== null) {
          return;
        }
        this.loadingTimer = window.setTimeout(() => {
          this.loadingTimer = null;
          if (this.loadingIndexes.size > 0 && !this.isLoading) {
            this.isLoading = true;
            this.emitCustomEvent("diva-loading-change", { loading: true });
          }
        }, 300);
        return;
      }
      if (this.loadingTimer !== null) {
        window.clearTimeout(this.loadingTimer);
        this.loadingTimer = null;
      }
      if (this.isLoading) {
        this.isLoading = false;
        this.emitCustomEvent("diva-loading-change", { loading: false });
      }
    }
    applyLayoutChange(next) {
      var _a, _b;
      const nextMode = (_a = next.mode) != null ? _a : this.layoutMode;
      const nextDirection = (_b = next.direction) != null ? _b : this.viewingDirection;
      if (this.layoutMode === nextMode && this.viewingDirection === nextDirection) {
        return;
      }
      this.layoutMode = nextMode;
      this.viewingDirection = nextDirection;
      this.buildOffsets();
      this.updateLoadedItemPositions();
      this.ensureScrollPlane();
      this.lockHorizontalPan();
      this.recenterAfterFit();
      this.maybeLoadMore();
    }
    emitCustomEvent(name, detail) {
      this.dispatchEvent(new CustomEvent(name, { detail }));
    }
    getCenterX() {
      return this.isSpreadMode() ? 1 : 0.5;
    }
    getRowBounds(index) {
      const yOffset = this.pageOffsets[index] || 0;
      const rowHeight = this.pageRowHeights[index] || this.pageHeights[index] || 1;
      const width = this.isSpreadMode() ? 2 : 1;
      return new OpenSeadragon.Rect(0, yOffset, width, rowHeight);
    }
    isSpreadMode() {
      return this.layoutMode !== "single";
    }
    getRowStartIndex(index) {
      if (!this.isSpreadMode()) {
        return index;
      }
      if (this.layoutMode === "spread-shift") {
        if (index == 0) {
          return 0;
        }
        return index % 2 == 1 ? index : index - 1;
      }
      return index - index % 2;
    }
    getRowEndIndex(startIndex) {
      const maxIndex = this.pageOffsets.length - 1;
      if (!this.isSpreadMode()) {
        return startIndex;
      }
      if (this.layoutMode === "spread-shift" && startIndex == 0) {
        return 0;
      }
      return Math.min(startIndex + 1, maxIndex);
    }
  };
  customElements.define("osd-viewer", OsdViewer);

  // build/elm-esm.js
  function F(arity, fun, wrapper) {
    wrapper.a = arity;
    wrapper.f = fun;
    return wrapper;
  }
  function F2(fun) {
    return F(2, fun, function(a) {
      return function(b) {
        return fun(a, b);
      };
    });
  }
  function F3(fun) {
    return F(3, fun, function(a) {
      return function(b) {
        return function(c) {
          return fun(a, b, c);
        };
      };
    });
  }
  function F4(fun) {
    return F(4, fun, function(a) {
      return function(b) {
        return function(c) {
          return function(d) {
            return fun(a, b, c, d);
          };
        };
      };
    });
  }
  function F5(fun) {
    return F(5, fun, function(a) {
      return function(b) {
        return function(c) {
          return function(d) {
            return function(e) {
              return fun(a, b, c, d, e);
            };
          };
        };
      };
    });
  }
  function F6(fun) {
    return F(6, fun, function(a) {
      return function(b) {
        return function(c) {
          return function(d) {
            return function(e) {
              return function(f) {
                return fun(a, b, c, d, e, f);
              };
            };
          };
        };
      };
    });
  }
  function F7(fun) {
    return F(7, fun, function(a) {
      return function(b) {
        return function(c) {
          return function(d) {
            return function(e) {
              return function(f) {
                return function(g) {
                  return fun(a, b, c, d, e, f, g);
                };
              };
            };
          };
        };
      };
    });
  }
  function F8(fun) {
    return F(8, fun, function(a) {
      return function(b) {
        return function(c) {
          return function(d) {
            return function(e) {
              return function(f) {
                return function(g) {
                  return function(h) {
                    return fun(a, b, c, d, e, f, g, h);
                  };
                };
              };
            };
          };
        };
      };
    });
  }
  function F9(fun) {
    return F(9, fun, function(a) {
      return function(b) {
        return function(c) {
          return function(d) {
            return function(e) {
              return function(f) {
                return function(g) {
                  return function(h) {
                    return function(i) {
                      return fun(a, b, c, d, e, f, g, h, i);
                    };
                  };
                };
              };
            };
          };
        };
      };
    });
  }
  function A2(fun, a, b) {
    return fun.a === 2 ? fun.f(a, b) : fun(a)(b);
  }
  function A3(fun, a, b, c) {
    return fun.a === 3 ? fun.f(a, b, c) : fun(a)(b)(c);
  }
  function A4(fun, a, b, c, d) {
    return fun.a === 4 ? fun.f(a, b, c, d) : fun(a)(b)(c)(d);
  }
  function A5(fun, a, b, c, d, e) {
    return fun.a === 5 ? fun.f(a, b, c, d, e) : fun(a)(b)(c)(d)(e);
  }
  function A6(fun, a, b, c, d, e, f) {
    return fun.a === 6 ? fun.f(a, b, c, d, e, f) : fun(a)(b)(c)(d)(e)(f);
  }
  function A7(fun, a, b, c, d, e, f, g) {
    return fun.a === 7 ? fun.f(a, b, c, d, e, f, g) : fun(a)(b)(c)(d)(e)(f)(g);
  }
  function A8(fun, a, b, c, d, e, f, g, h) {
    return fun.a === 8 ? fun.f(a, b, c, d, e, f, g, h) : fun(a)(b)(c)(d)(e)(f)(g)(h);
  }
  var _JsArray_empty = [];
  function _JsArray_length(array) {
    return array.length;
  }
  var _JsArray_initialize = F3(function(size, offset, func) {
    var result = new Array(size);
    for (var i = 0; i < size; i++) {
      result[i] = func(offset + i);
    }
    return result;
  });
  var _JsArray_initializeFromList = F2(function(max, ls) {
    var result = new Array(max);
    for (var i = 0; i < max && ls.b; i++) {
      result[i] = ls.a;
      ls = ls.b;
    }
    result.length = i;
    return _Utils_Tuple2(result, ls);
  });
  var _JsArray_unsafeGet = F2(function(index, array) {
    return array[index];
  });
  var _JsArray_unsafeSet = F3(function(index, value, array) {
    var length = array.length;
    var result = new Array(length);
    for (var i = 0; i < length; i++) {
      result[i] = array[i];
    }
    result[index] = value;
    return result;
  });
  var _JsArray_push = F2(function(value, array) {
    var length = array.length;
    var result = new Array(length + 1);
    for (var i = 0; i < length; i++) {
      result[i] = array[i];
    }
    result[length] = value;
    return result;
  });
  var _JsArray_foldl = F3(function(func, acc, array) {
    var length = array.length;
    for (var i = 0; i < length; i++) {
      acc = A2(func, array[i], acc);
    }
    return acc;
  });
  var _JsArray_foldr = F3(function(func, acc, array) {
    for (var i = array.length - 1; i >= 0; i--) {
      acc = A2(func, array[i], acc);
    }
    return acc;
  });
  var _JsArray_map = F2(function(func, array) {
    var length = array.length;
    var result = new Array(length);
    for (var i = 0; i < length; i++) {
      result[i] = func(array[i]);
    }
    return result;
  });
  var _JsArray_indexedMap = F3(function(func, offset, array) {
    var length = array.length;
    var result = new Array(length);
    for (var i = 0; i < length; i++) {
      result[i] = A2(func, offset + i, array[i]);
    }
    return result;
  });
  var _JsArray_slice = F3(function(from, to, array) {
    return array.slice(from, to);
  });
  var _JsArray_appendN = F3(function(n, dest, source) {
    var destLen = dest.length;
    var itemsToCopy = n - destLen;
    if (itemsToCopy > source.length) {
      itemsToCopy = source.length;
    }
    var size = destLen + itemsToCopy;
    var result = new Array(size);
    for (var i = 0; i < destLen; i++) {
      result[i] = dest[i];
    }
    for (var i = 0; i < itemsToCopy; i++) {
      result[i + destLen] = source[i];
    }
    return result;
  });
  var _Debug_log = F2(function(tag, value) {
    return value;
  });
  var _Debug_log_UNUSED = F2(function(tag, value) {
    console.log(tag + ": " + _Debug_toString(value));
    return value;
  });
  function _Debug_toString(value) {
    return "<internals>";
  }
  function _Debug_crash(identifier) {
    throw new Error("https://github.com/elm/core/blob/1.0.0/hints/" + identifier + ".md");
  }
  function _Utils_eq(x, y) {
    for (var pair, stack = [], isEqual = _Utils_eqHelp(x, y, 0, stack); isEqual && (pair = stack.pop()); isEqual = _Utils_eqHelp(pair.a, pair.b, 0, stack)) {
    }
    return isEqual;
  }
  function _Utils_eqHelp(x, y, depth, stack) {
    if (x === y) {
      return true;
    }
    if (typeof x !== "object" || x === null || y === null) {
      typeof x === "function" && _Debug_crash(5);
      return false;
    }
    if (depth > 100) {
      stack.push(_Utils_Tuple2(x, y));
      return true;
    }
    if (x.$ < 0) {
      x = $elm$core$Dict$toList(x);
      y = $elm$core$Dict$toList(y);
    }
    if (typeof DataView === "function" && x instanceof DataView) {
      var length = x.byteLength;
      if (y.byteLength !== length) {
        return false;
      }
      for (var i = 0; i < length; ++i) {
        if (x.getUint8(i) !== y.getUint8(i)) {
          return false;
        }
      }
    }
    for (var key in x) {
      if (!_Utils_eqHelp(x[key], y[key], depth + 1, stack)) {
        return false;
      }
    }
    return true;
  }
  var _Utils_equal = F2(_Utils_eq);
  var _Utils_notEqual = F2(function(a, b) {
    return !_Utils_eq(a, b);
  });
  function _Utils_cmp(x, y, ord) {
    if (typeof x !== "object") {
      return x === y ? (
        /*EQ*/
        0
      ) : x < y ? (
        /*LT*/
        -1
      ) : (
        /*GT*/
        1
      );
    }
    if (typeof x.$ === "undefined") {
      return (ord = _Utils_cmp(x.a, y.a)) ? ord : (ord = _Utils_cmp(x.b, y.b)) ? ord : _Utils_cmp(x.c, y.c);
    }
    for (; x.b && y.b && !(ord = _Utils_cmp(x.a, y.a)); x = x.b, y = y.b) {
    }
    return ord || (x.b ? (
      /*GT*/
      1
    ) : y.b ? (
      /*LT*/
      -1
    ) : (
      /*EQ*/
      0
    ));
  }
  var _Utils_lt = F2(function(a, b) {
    return _Utils_cmp(a, b) < 0;
  });
  var _Utils_le = F2(function(a, b) {
    return _Utils_cmp(a, b) < 1;
  });
  var _Utils_gt = F2(function(a, b) {
    return _Utils_cmp(a, b) > 0;
  });
  var _Utils_ge = F2(function(a, b) {
    return _Utils_cmp(a, b) >= 0;
  });
  var _Utils_compare = F2(function(x, y) {
    var n = _Utils_cmp(x, y);
    return n < 0 ? $elm$core$Basics$LT : n ? $elm$core$Basics$GT : $elm$core$Basics$EQ;
  });
  var _Utils_Tuple0 = 0;
  function _Utils_Tuple2(a, b) {
    return { a, b };
  }
  function _Utils_Tuple3(a, b, c) {
    return { a, b, c };
  }
  function _Utils_chr(c) {
    return c;
  }
  function _Utils_update(oldRecord, updatedFields) {
    var newRecord = {};
    for (var key in oldRecord) {
      newRecord[key] = oldRecord[key];
    }
    for (var key in updatedFields) {
      newRecord[key] = updatedFields[key];
    }
    return newRecord;
  }
  var _Utils_append = F2(_Utils_ap);
  function _Utils_ap(xs, ys) {
    if (typeof xs === "string") {
      return xs + ys;
    }
    if (!xs.b) {
      return ys;
    }
    var root = _List_Cons(xs.a, ys);
    xs = xs.b;
    for (var curr = root; xs.b; xs = xs.b) {
      curr = curr.b = _List_Cons(xs.a, ys);
    }
    return root;
  }
  var _List_Nil = { $: 0 };
  function _List_Cons(hd, tl) {
    return { $: 1, a: hd, b: tl };
  }
  var _List_cons = F2(_List_Cons);
  function _List_fromArray(arr) {
    var out = _List_Nil;
    for (var i = arr.length; i--; ) {
      out = _List_Cons(arr[i], out);
    }
    return out;
  }
  function _List_toArray(xs) {
    for (var out = []; xs.b; xs = xs.b) {
      out.push(xs.a);
    }
    return out;
  }
  var _List_map2 = F3(function(f, xs, ys) {
    for (var arr = []; xs.b && ys.b; xs = xs.b, ys = ys.b) {
      arr.push(A2(f, xs.a, ys.a));
    }
    return _List_fromArray(arr);
  });
  var _List_map3 = F4(function(f, xs, ys, zs) {
    for (var arr = []; xs.b && ys.b && zs.b; xs = xs.b, ys = ys.b, zs = zs.b) {
      arr.push(A3(f, xs.a, ys.a, zs.a));
    }
    return _List_fromArray(arr);
  });
  var _List_map4 = F5(function(f, ws, xs, ys, zs) {
    for (var arr = []; ws.b && xs.b && ys.b && zs.b; ws = ws.b, xs = xs.b, ys = ys.b, zs = zs.b) {
      arr.push(A4(f, ws.a, xs.a, ys.a, zs.a));
    }
    return _List_fromArray(arr);
  });
  var _List_map5 = F6(function(f, vs, ws, xs, ys, zs) {
    for (var arr = []; vs.b && ws.b && xs.b && ys.b && zs.b; vs = vs.b, ws = ws.b, xs = xs.b, ys = ys.b, zs = zs.b) {
      arr.push(A5(f, vs.a, ws.a, xs.a, ys.a, zs.a));
    }
    return _List_fromArray(arr);
  });
  var _List_sortBy = F2(function(f, xs) {
    return _List_fromArray(_List_toArray(xs).sort(function(a, b) {
      return _Utils_cmp(f(a), f(b));
    }));
  });
  var _List_sortWith = F2(function(f, xs) {
    return _List_fromArray(_List_toArray(xs).sort(function(a, b) {
      var ord = A2(f, a, b);
      return ord === $elm$core$Basics$EQ ? 0 : ord === $elm$core$Basics$LT ? -1 : 1;
    }));
  });
  var _Basics_add = F2(function(a, b) {
    return a + b;
  });
  var _Basics_sub = F2(function(a, b) {
    return a - b;
  });
  var _Basics_mul = F2(function(a, b) {
    return a * b;
  });
  var _Basics_fdiv = F2(function(a, b) {
    return a / b;
  });
  var _Basics_idiv = F2(function(a, b) {
    return a / b | 0;
  });
  var _Basics_pow = F2(Math.pow);
  var _Basics_remainderBy = F2(function(b, a) {
    return a % b;
  });
  var _Basics_modBy = F2(function(modulus, x) {
    var answer = x % modulus;
    return modulus === 0 ? _Debug_crash(11) : answer > 0 && modulus < 0 || answer < 0 && modulus > 0 ? answer + modulus : answer;
  });
  var _Basics_atan2 = F2(Math.atan2);
  var _Basics_ceiling = Math.ceil;
  var _Basics_floor = Math.floor;
  var _Basics_log = Math.log;
  function _Basics_not(bool) {
    return !bool;
  }
  var _Basics_and = F2(function(a, b) {
    return a && b;
  });
  var _Basics_or = F2(function(a, b) {
    return a || b;
  });
  var _Basics_xor = F2(function(a, b) {
    return a !== b;
  });
  var _String_cons = F2(function(chr, str) {
    return chr + str;
  });
  function _String_uncons(string) {
    var word = string.charCodeAt(0);
    return !isNaN(word) ? $elm$core$Maybe$Just(
      55296 <= word && word <= 56319 ? _Utils_Tuple2(_Utils_chr(string[0] + string[1]), string.slice(2)) : _Utils_Tuple2(_Utils_chr(string[0]), string.slice(1))
    ) : $elm$core$Maybe$Nothing;
  }
  var _String_append = F2(function(a, b) {
    return a + b;
  });
  function _String_length(str) {
    return str.length;
  }
  var _String_map = F2(function(func, string) {
    var len = string.length;
    var array = new Array(len);
    var i = 0;
    while (i < len) {
      var word = string.charCodeAt(i);
      if (55296 <= word && word <= 56319) {
        array[i] = func(_Utils_chr(string[i] + string[i + 1]));
        i += 2;
        continue;
      }
      array[i] = func(_Utils_chr(string[i]));
      i++;
    }
    return array.join("");
  });
  var _String_filter = F2(function(isGood, str) {
    var arr = [];
    var len = str.length;
    var i = 0;
    while (i < len) {
      var char = str[i];
      var word = str.charCodeAt(i);
      i++;
      if (55296 <= word && word <= 56319) {
        char += str[i];
        i++;
      }
      if (isGood(_Utils_chr(char))) {
        arr.push(char);
      }
    }
    return arr.join("");
  });
  var _String_foldl = F3(function(func, state, string) {
    var len = string.length;
    var i = 0;
    while (i < len) {
      var char = string[i];
      var word = string.charCodeAt(i);
      i++;
      if (55296 <= word && word <= 56319) {
        char += string[i];
        i++;
      }
      state = A2(func, _Utils_chr(char), state);
    }
    return state;
  });
  var _String_foldr = F3(function(func, state, string) {
    var i = string.length;
    while (i-- > 0) {
      var char = string[i];
      var word = string.charCodeAt(i);
      if (56320 <= word && word <= 57343) {
        i--;
        char = string[i] + char;
      }
      state = A2(func, _Utils_chr(char), state);
    }
    return state;
  });
  var _String_split = F2(function(sep, str) {
    return str.split(sep);
  });
  var _String_join = F2(function(sep, strs) {
    return strs.join(sep);
  });
  var _String_slice = F3(function(start, end, str) {
    return str.slice(start, end);
  });
  function _String_toLower(str) {
    return str.toLowerCase();
  }
  var _String_any = F2(function(isGood, string) {
    var i = string.length;
    while (i-- > 0) {
      var char = string[i];
      var word = string.charCodeAt(i);
      if (56320 <= word && word <= 57343) {
        i--;
        char = string[i] + char;
      }
      if (isGood(_Utils_chr(char))) {
        return true;
      }
    }
    return false;
  });
  var _String_all = F2(function(isGood, string) {
    var i = string.length;
    while (i-- > 0) {
      var char = string[i];
      var word = string.charCodeAt(i);
      if (56320 <= word && word <= 57343) {
        i--;
        char = string[i] + char;
      }
      if (!isGood(_Utils_chr(char))) {
        return false;
      }
    }
    return true;
  });
  var _String_contains = F2(function(sub, str) {
    return str.indexOf(sub) > -1;
  });
  var _String_startsWith = F2(function(sub, str) {
    return str.indexOf(sub) === 0;
  });
  var _String_endsWith = F2(function(sub, str) {
    return str.length >= sub.length && str.lastIndexOf(sub) === str.length - sub.length;
  });
  var _String_indexes = F2(function(sub, str) {
    var subLen = sub.length;
    if (subLen < 1) {
      return _List_Nil;
    }
    var i = 0;
    var is = [];
    while ((i = str.indexOf(sub, i)) > -1) {
      is.push(i);
      i = i + subLen;
    }
    return _List_fromArray(is);
  });
  function _String_fromNumber(number) {
    return number + "";
  }
  function _String_toInt(str) {
    var total = 0;
    var code0 = str.charCodeAt(0);
    var start = code0 == 43 || code0 == 45 ? 1 : 0;
    for (var i = start; i < str.length; ++i) {
      var code = str.charCodeAt(i);
      if (code < 48 || 57 < code) {
        return $elm$core$Maybe$Nothing;
      }
      total = 10 * total + code - 48;
    }
    return i == start ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just(code0 == 45 ? -total : total);
  }
  function _String_toFloat(s) {
    if (s.length === 0 || /[\sxbo]/.test(s)) {
      return $elm$core$Maybe$Nothing;
    }
    var n = +s;
    return n === n ? $elm$core$Maybe$Just(n) : $elm$core$Maybe$Nothing;
  }
  function _String_fromList(chars) {
    return _List_toArray(chars).join("");
  }
  function _Char_toCode(char) {
    var code = char.charCodeAt(0);
    if (55296 <= code && code <= 56319) {
      return (code - 55296) * 1024 + char.charCodeAt(1) - 56320 + 65536;
    }
    return code;
  }
  function _Char_fromCode(code) {
    return _Utils_chr(
      code < 0 || 1114111 < code ? "\uFFFD" : code <= 65535 ? String.fromCharCode(code) : (code -= 65536, String.fromCharCode(Math.floor(code / 1024) + 55296, code % 1024 + 56320))
    );
  }
  function _Char_toUpper(char) {
    return _Utils_chr(char.toUpperCase());
  }
  function _Char_toLower(char) {
    return _Utils_chr(char.toLowerCase());
  }
  function _Json_succeed(msg) {
    return {
      $: 0,
      a: msg
    };
  }
  function _Json_fail(msg) {
    return {
      $: 1,
      a: msg
    };
  }
  function _Json_decodePrim(decoder) {
    return { $: 2, b: decoder };
  }
  var _Json_decodeInt = _Json_decodePrim(function(value) {
    return typeof value !== "number" ? _Json_expecting("an INT", value) : -2147483647 < value && value < 2147483647 && (value | 0) === value ? $elm$core$Result$Ok(value) : isFinite(value) && !(value % 1) ? $elm$core$Result$Ok(value) : _Json_expecting("an INT", value);
  });
  var _Json_decodeBool = _Json_decodePrim(function(value) {
    return typeof value === "boolean" ? $elm$core$Result$Ok(value) : _Json_expecting("a BOOL", value);
  });
  var _Json_decodeFloat = _Json_decodePrim(function(value) {
    return typeof value === "number" ? $elm$core$Result$Ok(value) : _Json_expecting("a FLOAT", value);
  });
  var _Json_decodeValue = _Json_decodePrim(function(value) {
    return $elm$core$Result$Ok(_Json_wrap(value));
  });
  var _Json_decodeString = _Json_decodePrim(function(value) {
    return typeof value === "string" ? $elm$core$Result$Ok(value) : value instanceof String ? $elm$core$Result$Ok(value + "") : _Json_expecting("a STRING", value);
  });
  function _Json_decodeList(decoder) {
    return { $: 3, b: decoder };
  }
  var _Json_decodeField = F2(function(field, decoder) {
    return {
      $: 6,
      d: field,
      b: decoder
    };
  });
  var _Json_decodeIndex = F2(function(index, decoder) {
    return {
      $: 7,
      e: index,
      b: decoder
    };
  });
  function _Json_decodeKeyValuePairs(decoder) {
    return {
      $: 8,
      b: decoder
    };
  }
  function _Json_mapMany(f, decoders) {
    return {
      $: 9,
      f,
      g: decoders
    };
  }
  var _Json_andThen = F2(function(callback, decoder) {
    return {
      $: 10,
      b: decoder,
      h: callback
    };
  });
  function _Json_oneOf(decoders) {
    return {
      $: 11,
      g: decoders
    };
  }
  var _Json_map1 = F2(function(f, d1) {
    return _Json_mapMany(f, [d1]);
  });
  var _Json_map2 = F3(function(f, d1, d2) {
    return _Json_mapMany(f, [d1, d2]);
  });
  var _Json_map3 = F4(function(f, d1, d2, d3) {
    return _Json_mapMany(f, [d1, d2, d3]);
  });
  var _Json_map4 = F5(function(f, d1, d2, d3, d4) {
    return _Json_mapMany(f, [d1, d2, d3, d4]);
  });
  var _Json_map5 = F6(function(f, d1, d2, d3, d4, d5) {
    return _Json_mapMany(f, [d1, d2, d3, d4, d5]);
  });
  var _Json_map6 = F7(function(f, d1, d2, d3, d4, d5, d6) {
    return _Json_mapMany(f, [d1, d2, d3, d4, d5, d6]);
  });
  var _Json_map7 = F8(function(f, d1, d2, d3, d4, d5, d6, d7) {
    return _Json_mapMany(f, [d1, d2, d3, d4, d5, d6, d7]);
  });
  var _Json_map8 = F9(function(f, d1, d2, d3, d4, d5, d6, d7, d8) {
    return _Json_mapMany(f, [d1, d2, d3, d4, d5, d6, d7, d8]);
  });
  var _Json_runOnString = F2(function(decoder, string) {
    try {
      var value = JSON.parse(string);
      return _Json_runHelp(decoder, value);
    } catch (e) {
      return $elm$core$Result$Err(A2($elm$json$Json$Decode$Failure, "This is not valid JSON! " + e.message, _Json_wrap(string)));
    }
  });
  var _Json_run = F2(function(decoder, value) {
    return _Json_runHelp(decoder, _Json_unwrap(value));
  });
  function _Json_runHelp(decoder, value) {
    switch (decoder.$) {
      case 2:
        return decoder.b(value);
      case 5:
        return value === null ? $elm$core$Result$Ok(decoder.c) : _Json_expecting("null", value);
      case 3:
        if (!_Json_isArray(value)) {
          return _Json_expecting("a LIST", value);
        }
        return _Json_runArrayDecoder(decoder.b, value, _List_fromArray);
      case 4:
        if (!_Json_isArray(value)) {
          return _Json_expecting("an ARRAY", value);
        }
        return _Json_runArrayDecoder(decoder.b, value, _Json_toElmArray);
      case 6:
        var field = decoder.d;
        if (typeof value !== "object" || value === null || !(field in value)) {
          return _Json_expecting("an OBJECT with a field named `" + field + "`", value);
        }
        var result = _Json_runHelp(decoder.b, value[field]);
        return $elm$core$Result$isOk(result) ? result : $elm$core$Result$Err(A2($elm$json$Json$Decode$Field, field, result.a));
      case 7:
        var index = decoder.e;
        if (!_Json_isArray(value)) {
          return _Json_expecting("an ARRAY", value);
        }
        if (index >= value.length) {
          return _Json_expecting("a LONGER array. Need index " + index + " but only see " + value.length + " entries", value);
        }
        var result = _Json_runHelp(decoder.b, value[index]);
        return $elm$core$Result$isOk(result) ? result : $elm$core$Result$Err(A2($elm$json$Json$Decode$Index, index, result.a));
      case 8:
        if (typeof value !== "object" || value === null || _Json_isArray(value)) {
          return _Json_expecting("an OBJECT", value);
        }
        var keyValuePairs = _List_Nil;
        for (var key in value) {
          if (Object.prototype.hasOwnProperty.call(value, key)) {
            var result = _Json_runHelp(decoder.b, value[key]);
            if (!$elm$core$Result$isOk(result)) {
              return $elm$core$Result$Err(A2($elm$json$Json$Decode$Field, key, result.a));
            }
            keyValuePairs = _List_Cons(_Utils_Tuple2(key, result.a), keyValuePairs);
          }
        }
        return $elm$core$Result$Ok($elm$core$List$reverse(keyValuePairs));
      case 9:
        var answer = decoder.f;
        var decoders = decoder.g;
        for (var i = 0; i < decoders.length; i++) {
          var result = _Json_runHelp(decoders[i], value);
          if (!$elm$core$Result$isOk(result)) {
            return result;
          }
          answer = answer(result.a);
        }
        return $elm$core$Result$Ok(answer);
      case 10:
        var result = _Json_runHelp(decoder.b, value);
        return !$elm$core$Result$isOk(result) ? result : _Json_runHelp(decoder.h(result.a), value);
      case 11:
        var errors = _List_Nil;
        for (var temp = decoder.g; temp.b; temp = temp.b) {
          var result = _Json_runHelp(temp.a, value);
          if ($elm$core$Result$isOk(result)) {
            return result;
          }
          errors = _List_Cons(result.a, errors);
        }
        return $elm$core$Result$Err($elm$json$Json$Decode$OneOf($elm$core$List$reverse(errors)));
      case 1:
        return $elm$core$Result$Err(A2($elm$json$Json$Decode$Failure, decoder.a, _Json_wrap(value)));
      case 0:
        return $elm$core$Result$Ok(decoder.a);
    }
  }
  function _Json_runArrayDecoder(decoder, value, toElmValue) {
    var len = value.length;
    var array = new Array(len);
    for (var i = 0; i < len; i++) {
      var result = _Json_runHelp(decoder, value[i]);
      if (!$elm$core$Result$isOk(result)) {
        return $elm$core$Result$Err(A2($elm$json$Json$Decode$Index, i, result.a));
      }
      array[i] = result.a;
    }
    return $elm$core$Result$Ok(toElmValue(array));
  }
  function _Json_isArray(value) {
    return Array.isArray(value) || typeof FileList !== "undefined" && value instanceof FileList;
  }
  function _Json_toElmArray(array) {
    return A2($elm$core$Array$initialize, array.length, function(i) {
      return array[i];
    });
  }
  function _Json_expecting(type, value) {
    return $elm$core$Result$Err(A2($elm$json$Json$Decode$Failure, "Expecting " + type, _Json_wrap(value)));
  }
  var _Json_encode = F2(function(indentLevel, value) {
    return JSON.stringify(_Json_unwrap(value), null, indentLevel) + "";
  });
  function _Json_wrap(value) {
    return value;
  }
  function _Json_unwrap(value) {
    return value;
  }
  function _Json_emptyArray() {
    return [];
  }
  function _Json_emptyObject() {
    return {};
  }
  var _Json_addField = F3(function(key, value, object) {
    var unwrapped = _Json_unwrap(value);
    if (!(key === "toJSON" && typeof unwrapped === "function")) {
      object[key] = unwrapped;
    }
    return object;
  });
  function _Json_addEntry(func) {
    return F2(function(entry, array) {
      array.push(_Json_unwrap(func(entry)));
      return array;
    });
  }
  var _Json_encodeNull = _Json_wrap(null);
  function _Scheduler_succeed(value) {
    return {
      $: 0,
      a: value
    };
  }
  function _Scheduler_fail(error) {
    return {
      $: 1,
      a: error
    };
  }
  function _Scheduler_binding(callback) {
    return {
      $: 2,
      b: callback,
      c: null
    };
  }
  var _Scheduler_andThen = F2(function(callback, task) {
    return {
      $: 3,
      b: callback,
      d: task
    };
  });
  var _Scheduler_onError = F2(function(callback, task) {
    return {
      $: 4,
      b: callback,
      d: task
    };
  });
  function _Scheduler_receive(callback) {
    return {
      $: 5,
      b: callback
    };
  }
  var _Scheduler_guid = 0;
  function _Scheduler_rawSpawn(task) {
    var proc = {
      $: 0,
      e: _Scheduler_guid++,
      f: task,
      g: null,
      h: []
    };
    _Scheduler_enqueue(proc);
    return proc;
  }
  function _Scheduler_spawn(task) {
    return _Scheduler_binding(function(callback) {
      callback(_Scheduler_succeed(_Scheduler_rawSpawn(task)));
    });
  }
  function _Scheduler_rawSend(proc, msg) {
    proc.h.push(msg);
    _Scheduler_enqueue(proc);
  }
  var _Scheduler_send = F2(function(proc, msg) {
    return _Scheduler_binding(function(callback) {
      _Scheduler_rawSend(proc, msg);
      callback(_Scheduler_succeed(_Utils_Tuple0));
    });
  });
  function _Scheduler_kill(proc) {
    return _Scheduler_binding(function(callback) {
      var task = proc.f;
      if (task.$ === 2 && task.c) {
        task.c();
      }
      proc.f = null;
      callback(_Scheduler_succeed(_Utils_Tuple0));
    });
  }
  var _Scheduler_working = false;
  var _Scheduler_queue = [];
  function _Scheduler_enqueue(proc) {
    _Scheduler_queue.push(proc);
    if (_Scheduler_working) {
      return;
    }
    _Scheduler_working = true;
    while (proc = _Scheduler_queue.shift()) {
      _Scheduler_step(proc);
    }
    _Scheduler_working = false;
  }
  function _Scheduler_step(proc) {
    while (proc.f) {
      var rootTag = proc.f.$;
      if (rootTag === 0 || rootTag === 1) {
        while (proc.g && proc.g.$ !== rootTag) {
          proc.g = proc.g.i;
        }
        if (!proc.g) {
          return;
        }
        proc.f = proc.g.b(proc.f.a);
        proc.g = proc.g.i;
      } else if (rootTag === 2) {
        proc.f.c = proc.f.b(function(newRoot) {
          proc.f = newRoot;
          _Scheduler_enqueue(proc);
        });
        return;
      } else if (rootTag === 5) {
        if (proc.h.length === 0) {
          return;
        }
        proc.f = proc.f.b(proc.h.shift());
      } else {
        proc.g = {
          $: rootTag === 3 ? 0 : 1,
          b: proc.f.b,
          i: proc.g
        };
        proc.f = proc.f.d;
      }
    }
  }
  function _Process_sleep(time) {
    return _Scheduler_binding(function(callback) {
      var id = setTimeout(function() {
        callback(_Scheduler_succeed(_Utils_Tuple0));
      }, time);
      return function() {
        clearTimeout(id);
      };
    });
  }
  var _Platform_worker = F4(function(impl, flagDecoder, debugMetadata, args) {
    return _Platform_initialize(
      flagDecoder,
      args,
      impl.f5,
      impl.g5,
      impl.gY,
      function() {
        return function() {
        };
      }
    );
  });
  function _Platform_initialize(flagDecoder, args, init, update, subscriptions, stepperBuilder) {
    var result = A2(_Json_run, flagDecoder, _Json_wrap(args ? args["flags"] : void 0));
    $elm$core$Result$isOk(result) || _Debug_crash(
      2
      /**_UNUSED/, _Json_errorToString(result.a) /**/
    );
    var managers = {};
    var initPair = init(result.a);
    var model = initPair.a;
    var stepper = stepperBuilder(sendToApp, model);
    var ports = _Platform_setupEffects(managers, sendToApp);
    function sendToApp(msg, viewMetadata) {
      var pair = A2(update, msg, model);
      stepper(model = pair.a, viewMetadata);
      _Platform_enqueueEffects(managers, pair.b, subscriptions(model));
    }
    _Platform_enqueueEffects(managers, initPair.b, subscriptions(model));
    return ports ? { ports } : {};
  }
  var _Platform_effectManagers = {};
  function _Platform_setupEffects(managers, sendToApp) {
    var ports;
    for (var key in _Platform_effectManagers) {
      var manager = _Platform_effectManagers[key];
      if (manager.a) {
        ports = ports || {};
        ports[key] = manager.a(key, sendToApp);
      }
      managers[key] = _Platform_instantiateManager(manager, sendToApp);
    }
    return ports;
  }
  function _Platform_createManager(init, onEffects, onSelfMsg, cmdMap, subMap) {
    return {
      b: init,
      c: onEffects,
      d: onSelfMsg,
      e: cmdMap,
      f: subMap
    };
  }
  function _Platform_instantiateManager(info, sendToApp) {
    var router = {
      g: sendToApp,
      h: void 0
    };
    var onEffects = info.c;
    var onSelfMsg = info.d;
    var cmdMap = info.e;
    var subMap = info.f;
    function loop(state) {
      return A2(_Scheduler_andThen, loop, _Scheduler_receive(function(msg) {
        var value = msg.a;
        if (msg.$ === 0) {
          return A3(onSelfMsg, router, value, state);
        }
        return cmdMap && subMap ? A4(onEffects, router, value.i, value.j, state) : A3(onEffects, router, cmdMap ? value.i : value.j, state);
      }));
    }
    return router.h = _Scheduler_rawSpawn(A2(_Scheduler_andThen, loop, info.b));
  }
  var _Platform_sendToApp = F2(function(router, msg) {
    return _Scheduler_binding(function(callback) {
      router.g(msg);
      callback(_Scheduler_succeed(_Utils_Tuple0));
    });
  });
  var _Platform_sendToSelf = F2(function(router, msg) {
    return A2(_Scheduler_send, router.h, {
      $: 0,
      a: msg
    });
  });
  function _Platform_leaf(home) {
    return function(value) {
      return {
        $: 1,
        k: home,
        l: value
      };
    };
  }
  function _Platform_batch(list) {
    return {
      $: 2,
      m: list
    };
  }
  var _Platform_map = F2(function(tagger, bag) {
    return {
      $: 3,
      n: tagger,
      o: bag
    };
  });
  var _Platform_effectsQueue = [];
  var _Platform_effectsActive = false;
  function _Platform_enqueueEffects(managers, cmdBag, subBag) {
    _Platform_effectsQueue.push({ p: managers, q: cmdBag, r: subBag });
    if (_Platform_effectsActive) return;
    _Platform_effectsActive = true;
    for (var fx; fx = _Platform_effectsQueue.shift(); ) {
      _Platform_dispatchEffects(fx.p, fx.q, fx.r);
    }
    _Platform_effectsActive = false;
  }
  function _Platform_dispatchEffects(managers, cmdBag, subBag) {
    var effectsDict = {};
    _Platform_gatherEffects(true, cmdBag, effectsDict, null);
    _Platform_gatherEffects(false, subBag, effectsDict, null);
    for (var home in managers) {
      _Scheduler_rawSend(managers[home], {
        $: "fx",
        a: effectsDict[home] || { i: _List_Nil, j: _List_Nil }
      });
    }
  }
  function _Platform_gatherEffects(isCmd, bag, effectsDict, taggers) {
    switch (bag.$) {
      case 1:
        var home = bag.k;
        var effect = _Platform_toEffect(isCmd, home, taggers, bag.l);
        effectsDict[home] = _Platform_insert(isCmd, effect, effectsDict[home]);
        return;
      case 2:
        for (var list = bag.m; list.b; list = list.b) {
          _Platform_gatherEffects(isCmd, list.a, effectsDict, taggers);
        }
        return;
      case 3:
        _Platform_gatherEffects(isCmd, bag.o, effectsDict, {
          s: bag.n,
          t: taggers
        });
        return;
    }
  }
  function _Platform_toEffect(isCmd, home, taggers, value) {
    function applyTaggers(x) {
      for (var temp = taggers; temp; temp = temp.t) {
        x = temp.s(x);
      }
      return x;
    }
    var map = isCmd ? _Platform_effectManagers[home].e : _Platform_effectManagers[home].f;
    return A2(map, applyTaggers, value);
  }
  function _Platform_insert(isCmd, newEffect, effects) {
    effects = effects || { i: _List_Nil, j: _List_Nil };
    isCmd ? effects.i = _List_Cons(newEffect, effects.i) : effects.j = _List_Cons(newEffect, effects.j);
    return effects;
  }
  function _Platform_checkPortName(name) {
    if (_Platform_effectManagers[name]) {
      _Debug_crash(3, name);
    }
  }
  function _Platform_outgoingPort(name, converter) {
    _Platform_checkPortName(name);
    _Platform_effectManagers[name] = {
      e: _Platform_outgoingPortMap,
      u: converter,
      a: _Platform_setupOutgoingPort
    };
    return _Platform_leaf(name);
  }
  var _Platform_outgoingPortMap = F2(function(tagger, value) {
    return value;
  });
  function _Platform_setupOutgoingPort(name) {
    var subs = [];
    var converter = _Platform_effectManagers[name].u;
    var init = _Process_sleep(0);
    _Platform_effectManagers[name].b = init;
    _Platform_effectManagers[name].c = F3(function(router, cmdList, state) {
      for (; cmdList.b; cmdList = cmdList.b) {
        var currentSubs = subs;
        var value = _Json_unwrap(converter(cmdList.a));
        for (var i = 0; i < currentSubs.length; i++) {
          currentSubs[i](value);
        }
      }
      return init;
    });
    function subscribe(callback) {
      if (typeof callback !== "function") {
        throw new Error("Trying to subscribe an invalid callback on port `" + name + "`");
      }
      subs.push(callback);
    }
    function unsubscribe(callback) {
      subs = subs.slice();
      var index = subs.indexOf(callback);
      if (index >= 0) {
        subs.splice(index, 1);
      }
    }
    return {
      subscribe,
      unsubscribe
    };
  }
  function _Platform_incomingPort(name, converter) {
    _Platform_checkPortName(name);
    _Platform_effectManagers[name] = {
      f: _Platform_incomingPortMap,
      u: converter,
      a: _Platform_setupIncomingPort
    };
    return _Platform_leaf(name);
  }
  var _Platform_incomingPortMap = F2(function(tagger, finalTagger) {
    return function(value) {
      return tagger(finalTagger(value));
    };
  });
  function _Platform_setupIncomingPort(name, sendToApp) {
    var subs = _List_Nil;
    var converter = _Platform_effectManagers[name].u;
    var init = _Scheduler_succeed(null);
    _Platform_effectManagers[name].b = init;
    _Platform_effectManagers[name].c = F3(function(router, subList, state) {
      subs = subList;
      return init;
    });
    function send(incomingValue) {
      var result = A2(_Json_run, converter, _Json_wrap(incomingValue));
      $elm$core$Result$isOk(result) || _Debug_crash(4, name, result.a);
      var value = result.a;
      for (var temp = subs; temp.b; temp = temp.b) {
        sendToApp(temp.a(value));
      }
    }
    return { send };
  }
  var _VirtualDom_everTranslated = false;
  var _VirtualDom_divertHrefToApp;
  var _VirtualDom_doc = typeof document !== "undefined" ? document : {};
  function _VirtualDom_appendChild(parent, child) {
    parent.appendChild(child);
  }
  function _VirtualDom_insertBefore(parent, child, reference) {
    if (!(child.parentNode === parent && child.nextSibling === reference)) {
      parent.insertBefore(child, reference);
    }
  }
  function _VirtualDom_insertAfter(parent, child, reference) {
    if (!(child.parentNode === parent && child.previousSibling === reference)) {
      parent.insertBefore(child, reference === null ? parent.firstChild : reference.nextSibling);
    }
  }
  function _VirtualDom_moveBefore_(parent, child, reference) {
    if (!(child.parentNode === parent && child.nextSibling === reference)) {
      parent.moveBefore(child, reference);
    }
  }
  function _VirtualDom_moveAfter_(parent, child, reference) {
    if (!(child.parentNode === parent && child.previousSibling === reference)) {
      parent.moveBefore(child, reference === null ? parent.firstChild : reference.nextSibling);
    }
  }
  var _VirtualDom_supports_moveBefore = typeof Element !== "undefined" && typeof Element.prototype.moveBefore === "function";
  var _VirtualDom_moveBefore = _VirtualDom_supports_moveBefore ? _VirtualDom_moveBefore_ : _VirtualDom_insertBefore;
  var _VirtualDom_moveAfter = _VirtualDom_supports_moveBefore ? _VirtualDom_moveAfter_ : _VirtualDom_insertAfter;
  function _VirtualDom_remove(domNode) {
    var parentNode = domNode.parentNode;
    if (parentNode) {
      parentNode.removeChild(domNode);
    }
  }
  function _VirtualDom_createTNode(domNode) {
    return {
      r: domNode,
      s: /* @__PURE__ */ Object.create(null)
    };
  }
  var _VirtualDom_init = F4(function(virtualNode, flagDecoder, debugMetadata, args) {
    var node = args["node"];
    node.parentNode.replaceChild(
      _VirtualDom_render(virtualNode, function() {
      }, _VirtualDom_createTNode(void 0)),
      node
    );
    return {};
  });
  function _VirtualDom_text(string) {
    return {
      $: 0,
      a: string
    };
  }
  var _VirtualDom_nodeNS = F2(function(namespace, tag) {
    return F2(function(factList, kidList) {
      for (var kids = []; kidList.b; kidList = kidList.b) {
        kids.push(kidList.a);
      }
      return {
        $: 1,
        c: tag,
        d: _VirtualDom_organizeFacts(factList),
        e: kids,
        f: namespace,
        // Unused, only exists for backwards compatibility with:
        // https://github.com/elm-explorations/test/blob/9669a27d84fc29175364c7a60d5d700771a2801e/src/Test/Html/Internal/ElmHtml/InternalTypes.elm#L279
        // https://github.com/dillonkearns/elm-pages/blob/fa1d0347016e20917b412de5c3657c2e6e095087/src/Test/Html/Internal/ElmHtml/InternalTypes.elm#L281
        b: 0
      };
    });
  });
  var _VirtualDom_node = _VirtualDom_nodeNS(void 0);
  var _VirtualDom_keyedNodeNS = F2(function(namespace, tag) {
    return F2(function(factList, kidList) {
      for (var kids = [], kidsMap = /* @__PURE__ */ Object.create(null); kidList.b; kidList = kidList.b) {
        var kid = kidList.a;
        var key = kid.a;
        while (key in kidsMap) {
          key += _VirtualDom_POSTFIX;
          kid = _Utils_Tuple2(key, kid.b);
        }
        kids.push(kid);
        kidsMap[key] = kid.b;
      }
      return {
        $: 2,
        c: tag,
        d: _VirtualDom_organizeFacts(factList),
        // e holds the order and length of the kids.
        e: kids,
        // t is a dict from key to node.
        // Note when iterating JavaScript objects, numeric-looking keys come first.
        // So we need both e and t.
        // Another reason is backwards compatibility with:
        // https://github.com/elm-explorations/test/blob/d5eb84809de0f8bbf50303efd26889092c800609/src/Elm/Kernel/HtmlAsJson.js#L37
        // https://github.com/dillonkearns/elm-pages/blob/fa1d0347016e20917b412de5c3657c2e6e095087/generator/src/build.js#L675
        t: kidsMap,
        f: namespace,
        b: 0
        // See _VirtualDom_nodeNS.
      };
    });
  });
  var _VirtualDom_keyedNode = _VirtualDom_keyedNodeNS(void 0);
  var _VirtualDom_map = F2(function(tagger, node) {
    return {
      $: 4,
      j: tagger,
      k: node,
      b: 0
      // See _VirtualDom_nodeNS.
    };
  });
  function _VirtualDom_thunk(refs, thunk) {
    return {
      $: 5,
      l: refs,
      m: thunk,
      k: void 0
    };
  }
  var _VirtualDom_lazy = F2(function(func, a) {
    return _VirtualDom_thunk([func, a], function() {
      return func(a);
    });
  });
  var _VirtualDom_lazy2 = F3(function(func, a, b) {
    return _VirtualDom_thunk([func, a, b], function() {
      return A2(func, a, b);
    });
  });
  var _VirtualDom_lazy3 = F4(function(func, a, b, c) {
    return _VirtualDom_thunk([func, a, b, c], function() {
      return A3(func, a, b, c);
    });
  });
  var _VirtualDom_lazy4 = F5(function(func, a, b, c, d) {
    return _VirtualDom_thunk([func, a, b, c, d], function() {
      return A4(func, a, b, c, d);
    });
  });
  var _VirtualDom_lazy5 = F6(function(func, a, b, c, d, e) {
    return _VirtualDom_thunk([func, a, b, c, d, e], function() {
      return A5(func, a, b, c, d, e);
    });
  });
  var _VirtualDom_lazy6 = F7(function(func, a, b, c, d, e, f) {
    return _VirtualDom_thunk([func, a, b, c, d, e, f], function() {
      return A6(func, a, b, c, d, e, f);
    });
  });
  var _VirtualDom_lazy7 = F8(function(func, a, b, c, d, e, f, g) {
    return _VirtualDom_thunk([func, a, b, c, d, e, f, g], function() {
      return A7(func, a, b, c, d, e, f, g);
    });
  });
  var _VirtualDom_lazy8 = F9(function(func, a, b, c, d, e, f, g, h) {
    return _VirtualDom_thunk([func, a, b, c, d, e, f, g, h], function() {
      return A8(func, a, b, c, d, e, f, g, h);
    });
  });
  var _VirtualDom_on = F2(function(key, handler) {
    return {
      $: "a0",
      n: key,
      o: handler
    };
  });
  var _VirtualDom_style = F2(function(key, value) {
    return {
      $: "a1",
      n: key,
      o: value
    };
  });
  var _VirtualDom_property = F2(function(key, value) {
    return {
      $: "a2",
      n: key,
      o: value
    };
  });
  var _VirtualDom_attribute = F2(function(key, value) {
    return {
      $: "a3",
      n: key,
      o: value
    };
  });
  var _VirtualDom_attributeNS = F3(function(namespace, key, value) {
    return {
      $: "a4",
      n: key,
      o: { f: namespace, o: value }
    };
  });
  var _VirtualDom_RE_script = /^script$/i;
  var _VirtualDom_RE_on_formAction = /^(on|formAction$)/i;
  var _VirtualDom_RE_js_html = /^\s*(j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:|d\s*a\s*t\s*a\s*:\s*t\s*e\s*x\s*t\s*\/\s*h\s*t\s*m\s*l\s*(,|;))/i;
  function _VirtualDom_noScript(tag) {
    return _VirtualDom_RE_script.test(tag) ? "p" : tag;
  }
  function _VirtualDom_noOnOrFormAction(key) {
    return _VirtualDom_RE_on_formAction.test(key) ? "data-" + key : key;
  }
  function _VirtualDom_noInnerHtmlOrFormAction(key) {
    return key == "innerHTML" || key == "outerHTML" || key == "formAction" ? "data-" + key : key;
  }
  function _VirtualDom_noJavaScriptOrHtmlUri(value) {
    return _VirtualDom_RE_js_html.test(value) ? (
      /**/
      ""
    ) : value;
  }
  function _VirtualDom_noJavaScriptOrHtmlJson(value) {
    return typeof _Json_unwrap(value) === "string" && _VirtualDom_RE_js_html.test(_Json_unwrap(value)) || Array.isArray(_Json_unwrap(value)) && _VirtualDom_RE_js_html.test(String(_Json_unwrap(value))) ? _Json_wrap(
      /**/
      ""
      //*//**_UNUSED/'javascript:alert("This is an XSS vector. Please use ports or web components instead.")'//*/
    ) : value;
  }
  var _VirtualDom_mapAttribute = F2(function(func, attr) {
    return attr.$ === "a0" ? A2(_VirtualDom_on, attr.n, _VirtualDom_mapHandler(func, attr.o)) : attr;
  });
  function _VirtualDom_mapHandler(func, handler) {
    var tag = $elm$virtual_dom$VirtualDom$toHandlerInt(handler);
    return {
      $: handler.$,
      a: !tag ? A2($elm$json$Json$Decode$map, func, handler.a) : A3(
        $elm$json$Json$Decode$map2,
        tag < 3 ? _VirtualDom_mapEventTuple : _VirtualDom_mapEventRecord,
        $elm$json$Json$Decode$succeed(func),
        handler.a
      )
    };
  }
  var _VirtualDom_mapEventTuple = F2(function(func, tuple) {
    return _Utils_Tuple2(func(tuple.a), tuple.b);
  });
  var _VirtualDom_mapEventRecord = F2(function(func, record) {
    return {
      aA: func(record.aA),
      dL: record.dL,
      dC: record.dC
    };
  });
  var _VirtualDom_elmExplorationsTestBackwardsCompatibility = typeof _Test_runThunk === "function";
  function _VirtualDom_organizeFacts(factList) {
    var facts = {};
    facts[_VirtualDom_markerProperty] = true;
    for (; factList.b; factList = factList.b) {
      var entry = factList.a;
      var tag = entry.$;
      var key = entry.n;
      var value = entry.o;
      if (tag === "a2") {
        key === "className" ? _VirtualDom_addClass(facts, key, _Json_unwrap(value)) : facts[key] = _Json_unwrap(value);
        continue;
      }
      var subFacts = facts[tag] || (facts[tag] = {});
      tag === "a3" && key === "class" ? _VirtualDom_elmExplorationsTestBackwardsCompatibility ? _VirtualDom_addClass(facts, "className", value) : _VirtualDom_addClass(subFacts, key, value) : subFacts[key] = value;
    }
    return facts;
  }
  function _VirtualDom_addClass(object, key, newClass) {
    var classes = object[key];
    object[key] = classes ? classes + " " + newClass : newClass;
  }
  function _VirtualDom_render(vNode, eventNode, tNode) {
    var tag = vNode.$;
    if (tag === 5) {
      return _VirtualDom_render(vNode.k || (vNode.k = vNode.m()), eventNode, tNode);
    }
    if (tag === 4) {
      return _VirtualDom_render(vNode.k, function(msg, isSync) {
        return eventNode(vNode.j(msg), isSync);
      }, tNode);
    }
    if (tag === 0) {
      var domNode = _VirtualDom_doc.createTextNode(vNode.a);
      tNode.r = domNode;
      return domNode;
    }
    if (tag === 3) {
      var domNode = vNode.h(vNode.g);
      _VirtualDom_applyFacts(domNode, eventNode, {}, vNode.d);
      tNode.r = domNode;
      return domNode;
    }
    var domNode = vNode.f ? _VirtualDom_doc.createElementNS(vNode.f, vNode.c) : _VirtualDom_doc.createElement(vNode.c);
    if (_VirtualDom_divertHrefToApp && vNode.c == "a") {
      domNode.addEventListener("click", _VirtualDom_divertHrefToApp(domNode));
    }
    _VirtualDom_applyFacts(domNode, eventNode, {}, vNode.d);
    if (tag === 1) {
      for (var kids = vNode.e, i = 0; i < kids.length; i++) {
        var childTNode = _VirtualDom_createTNode(void 0);
        var childDomNode = _VirtualDom_render(kids[i], eventNode, childTNode);
        tNode.s[i] = childTNode;
        _VirtualDom_appendChild(domNode, childDomNode);
      }
    } else {
      for (var kids = vNode.e, i = 0; i < kids.length; i++) {
        var kid = kids[i];
        var childTNode = _VirtualDom_createTNode(void 0);
        var childDomNode = _VirtualDom_render(kid.b, eventNode, childTNode);
        tNode.s[kid.a] = childTNode;
        _VirtualDom_appendChild(domNode, childDomNode);
      }
    }
    tNode.r = domNode;
    return domNode;
  }
  function _VirtualDom_renderTranslated(vNode, eventNode, tNode) {
    var tag = vNode.$;
    if (tag === 5) {
      return _VirtualDom_renderTranslated(vNode.k, eventNode, tNode);
    }
    if (tag === 4) {
      return _VirtualDom_renderTranslated(vNode.k, function(msg, isSync) {
        return eventNode(vNode.j(msg), isSync);
      }, tNode);
    }
    if (tag === 0) {
      var newNode = _VirtualDom_doc.createTextNode(vNode.a);
      tNode.r = newNode;
      return newNode;
    }
    return tNode.r;
  }
  function _VirtualDom_applyFacts(domNode, eventNode, prevFacts, facts) {
    if (prevFacts.a1 !== void 0) {
      _VirtualDom_removeStyles(domNode, prevFacts.a1, facts.a1 || {});
    }
    _VirtualDom_removeProps(domNode, prevFacts, facts);
    if (prevFacts.a3 !== void 0) {
      _VirtualDom_removeAttrs(domNode, prevFacts.a3, facts.a3 || {});
    }
    if (prevFacts.a4 !== void 0) {
      _VirtualDom_removeAttrsNS(domNode, prevFacts.a4, facts.a4 || {});
    }
    if (facts.a1 !== void 0) {
      _VirtualDom_applyStyles(domNode, prevFacts.a1 || {}, facts.a1);
    }
    if (facts.a3 !== void 0) {
      _VirtualDom_applyAttrs(domNode, prevFacts.a3 || {}, facts.a3);
    }
    if (facts.a4 !== void 0) {
      _VirtualDom_applyAttrsNS(domNode, prevFacts.a4 || {}, facts.a4);
    }
    _VirtualDom_applyProps(domNode, facts);
    if (facts.a0 !== void 0 || prevFacts.a0 !== void 0) {
      _VirtualDom_applyEvents(domNode, eventNode, facts.a0 || {});
    }
  }
  function _VirtualDom_applyStyles(domNode, prevStyles, styles) {
    for (var key in styles) {
      var value = styles[key];
      if (value !== prevStyles[key]) {
        if (key.charCodeAt(0) === 45) {
          domNode.style.setProperty(key, value);
        } else {
          domNode.style[key] = value;
        }
      }
    }
  }
  function _VirtualDom_removeStyles(domNode, prevStyles, styles) {
    for (var key in prevStyles) {
      if (!(key in styles)) {
        if (key.charCodeAt(0) === 45) {
          domNode.style.removeProperty(key);
        } else {
          domNode.style[key] = "";
        }
      }
    }
  }
  function _VirtualDom_applyProps(domNode, props) {
    for (var key in props) {
      if (key === "a0" || key === "a1" || key === "a3" || key === "a4" || key === _VirtualDom_markerProperty) {
        continue;
      }
      var value = props[key];
      if (value !== domNode[key]) {
        domNode[key] = value;
      }
    }
  }
  function _VirtualDom_removeProps(domNode, prevProps, props) {
    for (var key in prevProps) {
      if (key === "a0" || key === "a1" || key === "a3" || key === "a4" || key === _VirtualDom_markerProperty) {
        continue;
      }
      if (!(key in props)) {
        var value = prevProps[key];
        switch (typeof value) {
          // Most string properties default to the empty string.
          case "string":
            domNode[key] = "";
            break;
          // Most boolean properties default to false.
          case "boolean":
            domNode[key] = false;
            break;
        }
        delete domNode[key];
      }
    }
  }
  function _VirtualDom_applyAttrs(domNode, prevAttrs, attrs) {
    for (var key in attrs) {
      var value = attrs[key];
      if (value !== prevAttrs[key]) {
        domNode.setAttribute(key, value);
      }
    }
  }
  function _VirtualDom_removeAttrs(domNode, prevAttrs, attrs) {
    for (var key in prevAttrs) {
      if (!(key in attrs)) {
        domNode.removeAttribute(key);
      }
    }
  }
  function _VirtualDom_applyAttrsNS(domNode, prevNsAttrs, nsAttrs) {
    for (var key in nsAttrs) {
      var pair = nsAttrs[key];
      var namespace = pair.f;
      var value = pair.o;
      var previous = prevNsAttrs[key];
      if (!previous) {
        domNode.setAttributeNS(namespace, key, value);
      } else if (previous.f !== namespace) {
        domNode.removeAttributeNS(previous.f, key);
        domNode.setAttributeNS(namespace, key, value);
      } else if (previous.o !== value) {
        domNode.setAttributeNS(namespace, key, value);
      }
    }
  }
  function _VirtualDom_removeAttrsNS(domNode, prevNsAttrs, nsAttrs) {
    for (var key in prevNsAttrs) {
      if (!(key in nsAttrs)) {
        domNode.removeAttributeNS(prevNsAttrs[key].f, key);
      }
    }
  }
  function _VirtualDom_applyEvents(domNode, eventNode, events) {
    var allCallbacks = domNode.elmFs || (domNode.elmFs = {});
    for (var key in events) {
      var newHandler = events[key];
      var oldCallback = allCallbacks[key];
      if (!newHandler) {
        domNode.removeEventListener(key, oldCallback);
        delete allCallbacks[key];
        continue;
      }
      if (oldCallback) {
        var oldHandler = oldCallback.p;
        if (oldHandler.$ === newHandler.$) {
          oldCallback.p = newHandler;
          oldCallback.q = eventNode;
          continue;
        }
        domNode.removeEventListener(key, oldCallback);
      }
      oldCallback = _VirtualDom_makeCallback(eventNode, newHandler);
      domNode.addEventListener(
        key,
        oldCallback,
        _VirtualDom_passiveSupported && { passive: $elm$virtual_dom$VirtualDom$toHandlerInt(newHandler) < 2 }
      );
      allCallbacks[key] = oldCallback;
    }
    for (key in allCallbacks) {
      if (!(key in events)) {
        domNode.removeEventListener(key, allCallbacks[key]);
        delete allCallbacks[key];
      }
    }
  }
  function _VirtualDom_lazyUpdateEvents(domNode, eventNode) {
    var allCallbacks = domNode.elmFs;
    if (allCallbacks) {
      for (var key in allCallbacks) {
        var oldCallback = allCallbacks[key];
        oldCallback.q = eventNode;
      }
    }
  }
  var _VirtualDom_passiveSupported;
  try {
    window.addEventListener("t", null, Object.defineProperty({}, "passive", {
      get: function() {
        _VirtualDom_passiveSupported = true;
      }
    }));
  } catch (e) {
  }
  function _VirtualDom_makeCallback(initialEventNode, initialHandler) {
    function callback(event) {
      var handler = callback.p;
      var eventNode = callback.q;
      var result = _Json_runHelp(handler.a, event);
      if (!$elm$core$Result$isOk(result)) {
        return;
      }
      var tag = $elm$virtual_dom$VirtualDom$toHandlerInt(handler);
      var value = result.a;
      var message = !tag ? value : tag < 3 ? value.a : value.aA;
      var stopPropagation = tag == 1 ? value.b : tag == 3 && value.dL;
      var currentEventNode = (stopPropagation && event.stopPropagation(), (tag == 2 ? value.b : tag == 3 && value.dC) && event.preventDefault(), eventNode);
      currentEventNode(message, stopPropagation);
    }
    callback.p = initialHandler;
    callback.q = initialEventNode;
    return callback;
  }
  function _VirtualDom_diff(_x, y) {
    return y;
  }
  function _VirtualDom_diffHelp(x, y, eventNode, tNode) {
    if (x === y) {
      return {
        r: _VirtualDom_quickVisit(x, y, eventNode, tNode),
        u: false,
        v: false
      };
    }
    while (x.$ === 4) {
      x = x.k;
    }
    if (y.$ === 4) {
      return _VirtualDom_diffHelp(x, y.k, function(msg, isSync) {
        return eventNode(y.j(msg), isSync);
      }, tNode);
    }
    if (x.$ === 5) {
      if (y.$ === 5) {
        var xRefs = x.l;
        var yRefs = y.l;
        var i = xRefs.length;
        var same = i === yRefs.length;
        while (same && i--) {
          same = xRefs[i] === yRefs[i];
        }
        if (same) {
          y.k = x.k;
          return {
            r: _VirtualDom_quickVisit(x, y, eventNode, tNode),
            u: false,
            v: false
          };
        }
        y.k = y.m();
        return _VirtualDom_diffHelp(x.k, y.k, eventNode, tNode);
      } else {
        return _VirtualDom_diffHelp(x.k, y, eventNode, tNode);
      }
    }
    if (y.$ === 5) {
      return _VirtualDom_diffHelp(x, y.k || (y.k = y.m()), eventNode, tNode);
    }
    var domNode = tNode.r;
    var xType = x.$;
    var yType = y.$;
    if (xType !== yType) {
      if (xType === 1 && yType === 2) {
        x = _VirtualDom_upkey(x, y, tNode);
        xType = 2;
      } else if (xType === 2 && yType === 1) {
        x = _VirtualDom_dekey(x, tNode);
        xType = 1;
      } else {
        return _VirtualDom_applyPatchRedraw(x, y, eventNode, tNode);
      }
    }
    switch (yType) {
      case 0:
        if (x.a !== y.a) {
          if (!domNode.parentNode || domNode.data !== x.a) {
            return {
              r: domNode,
              u: true,
              v: false
            };
          }
          if (_VirtualDom_everTranslated) {
            var newNode = _VirtualDom_doc.createTextNode(y.a);
            tNode.r = newNode;
            domNode.parentNode.replaceChild(newNode, domNode);
            domNode = newNode;
          } else {
            domNode.data = y.a;
          }
        }
        return {
          r: domNode,
          u: false,
          v: false
        };
      case 1:
        return _VirtualDom_diffNodes(domNode, x, y, eventNode, tNode, _VirtualDom_diffKids);
      case 2:
        return _VirtualDom_diffNodes(domNode, x, y, eventNode, tNode, _VirtualDom_diffKeyedKids);
      case 3:
        if (x.h !== y.h) {
          return _VirtualDom_applyPatchRedraw(x, y, eventNode, tNode);
        }
        _VirtualDom_applyFacts(domNode, eventNode, x.d, y.d);
        var patch = y.i(x.g, y.g);
        patch && patch(domNode);
        return {
          r: domNode,
          u: false,
          v: false
        };
    }
  }
  function _VirtualDom_quickVisit(x, y, eventNode, tNode) {
    switch (y.$) {
      case 4:
        return _VirtualDom_quickVisit(x.k, y.k, function(msg, isSync) {
          return eventNode(y.j(msg), isSync);
        }, tNode);
      case 5:
        return _VirtualDom_quickVisit(x.k, y.k, eventNode, tNode);
    }
    var domNode = tNode.r;
    switch (y.$) {
      case 0:
        return domNode;
      case 1:
        _VirtualDom_applyProps(domNode, y.d);
        _VirtualDom_lazyUpdateEvents(domNode, eventNode);
        for (var xKids = x.e, yKids = y.e, i = 0; i < yKids.length; i++) {
          _VirtualDom_quickVisit(xKids[i], yKids[i], eventNode, tNode.s[i]);
        }
        return domNode;
      case 2:
        _VirtualDom_applyProps(domNode, y.d);
        _VirtualDom_lazyUpdateEvents(domNode, eventNode);
        for (var xKids = x.e, yKids = y.e, i = 0; i < yKids.length; i++) {
          var xKid = xKids[i];
          var yKid = yKids[i];
          _VirtualDom_quickVisit(xKid.b, yKid.b, eventNode, tNode.s[yKid.a]);
        }
        return domNode;
      case 3:
        _VirtualDom_applyProps(domNode, y.d);
        _VirtualDom_lazyUpdateEvents(domNode, eventNode);
        return domNode;
    }
  }
  function _VirtualDom_diffNodes(domNode, x, y, eventNode, tNode, diffKids) {
    if (x.c !== y.c || x.f !== y.f) {
      return _VirtualDom_applyPatchRedraw(x, y, eventNode, tNode);
    }
    _VirtualDom_applyFacts(domNode, eventNode, x.d, y.d);
    var translated = diffKids(domNode, x, y, eventNode, tNode);
    if (translated) {
      _VirtualDom_everTranslated = true;
      for (var current = null, kids = y.e, i = kids.length - 1, j = domNode.childNodes.length - 1; i >= 0; i--) {
        var kid = kids[i];
        var vNode = y.$ === 2 ? kid.b : kid;
        var child = _VirtualDom_renderTranslated(vNode, eventNode, tNode.s[y.$ === 2 ? kid.a : i]);
        if (child.parentNode === domNode) {
          for (; j >= 0; j--) {
            current = domNode.childNodes[j];
            if (current === child) {
              j--;
              break;
            }
            if (current.nodeType === 3 || current.localName === "font") {
              domNode.removeChild(current);
            }
          }
        } else {
          _VirtualDom_insertBefore(domNode, child, current);
          current = child;
        }
      }
      for (; j >= 0; j--) {
        current = domNode.childNodes[j];
        if (current.nodeType === 3 || current.localName === "font") {
          domNode.removeChild(current);
        }
      }
    }
    return {
      r: domNode,
      u: false,
      v: false
    };
  }
  function _VirtualDom_diffKids(parentDomNode, xParent, yParent, eventNode, tNode) {
    var xKids = xParent.e;
    var yKids = yParent.e;
    var xLen = xKids.length;
    var yLen = yKids.length;
    var translated = false;
    var previousSibling = null;
    for (var minLen = xLen < yLen ? xLen : yLen, i = 0; i < minLen; i++) {
      var diffReturn = _VirtualDom_diffHelp(xKids[i], yKids[i], eventNode, tNode.s[i]);
      var domNode = diffReturn.r;
      if (diffReturn.u) {
        translated = true;
      }
      if (diffReturn.v) {
        _VirtualDom_insertAfter(parentDomNode, domNode, previousSibling);
        previousSibling = domNode;
      } else if (domNode.parentNode === parentDomNode) {
        previousSibling = domNode;
      }
    }
    if (xLen > yLen) {
      for (var i = yLen; i < xLen; i++) {
        _VirtualDom_remove(tNode.s[i].r);
        delete tNode.s[i];
      }
    } else if (xLen < yLen) {
      for (var i = xLen; i < yLen; i++) {
        var y = yKids[i];
        var childTNode = _VirtualDom_createTNode(void 0);
        var domNode = _VirtualDom_render(y, eventNode, childTNode);
        tNode.s[i] = childTNode;
        _VirtualDom_appendChild(parentDomNode, domNode);
      }
    }
    return translated;
  }
  function _VirtualDom_diffKeyedKids(parentDomNode, xParent, yParent, eventNode, tNode) {
    var xKids = xParent.e;
    var yKids = yParent.e;
    var xKidsMap = xParent.t;
    var yKidsMap = yParent.t;
    var xIndexLower = 0;
    var yIndexLower = 0;
    var xIndexUpper = xKids.length - 1;
    var yIndexUpper = yKids.length - 1;
    var domNodeLower = null;
    var domNodeUpper = null;
    var translated = false;
    var handleDiffReturn = function(diffReturn2, upper) {
      var domNode2 = diffReturn2.r;
      if (diffReturn2.u) {
        translated = true;
      }
      if (diffReturn2.v) {
        if (upper) {
          _VirtualDom_insertBefore(parentDomNode, domNode2, domNodeUpper);
          domNodeUpper = domNode2;
        } else {
          _VirtualDom_insertAfter(parentDomNode, domNode2, domNodeLower);
          domNodeLower = domNode2;
        }
      } else if (domNode2.parentNode === parentDomNode) {
        if (upper) {
          domNodeUpper = domNode2;
        } else {
          domNodeLower = domNode2;
        }
      }
    };
    while (true) {
      while (xIndexLower <= xIndexUpper && yIndexLower <= yIndexUpper) {
        var xKid = xKids[xIndexLower];
        var yKid = yKids[yIndexLower];
        var xKey = xKid.a;
        var yKey = yKid.a;
        var x = xKid.b;
        var y = yKid.b;
        if (xKey === yKey) {
          var diffReturn = _VirtualDom_diffHelp(x, y, eventNode, tNode.s[yKey]);
          xIndexLower++;
          yIndexLower++;
          handleDiffReturn(diffReturn, false);
          continue;
        }
        var xMoved = false;
        if (xKey in yKidsMap) {
          xMoved = true;
        } else {
          _VirtualDom_remove(tNode.s[xKey].r);
          delete tNode.s[xKey];
          xIndexLower++;
        }
        if (yKey in xKidsMap) {
          if (xMoved) {
            break;
          }
        } else {
          var childTNode = _VirtualDom_createTNode(void 0);
          var domNode = _VirtualDom_render(y, eventNode, childTNode);
          tNode.s[yKey] = childTNode;
          _VirtualDom_insertAfter(parentDomNode, domNode, domNodeLower);
          yIndexLower++;
          domNodeLower = domNode;
        }
      }
      while (xIndexUpper > xIndexLower && yIndexUpper > yIndexLower) {
        var xKid = xKids[xIndexUpper];
        var yKid = yKids[yIndexUpper];
        var xKey = xKid.a;
        var yKey = yKid.a;
        var x = xKid.b;
        var y = yKid.b;
        if (xKey === yKey) {
          var diffReturn = _VirtualDom_diffHelp(x, y, eventNode, tNode.s[yKey]);
          xIndexUpper--;
          yIndexUpper--;
          handleDiffReturn(diffReturn, true);
          continue;
        }
        var xMoved = false;
        if (xKey in yKidsMap) {
          xMoved = true;
        } else {
          _VirtualDom_remove(tNode.s[xKey].r);
          delete tNode.s[xKey];
          xIndexUpper--;
        }
        if (yKey in xKidsMap) {
          if (xMoved) {
            break;
          }
        } else {
          var childTNode = _VirtualDom_createTNode(void 0);
          var domNode = _VirtualDom_render(y, eventNode, childTNode);
          tNode.s[yKey] = childTNode;
          _VirtualDom_insertBefore(parentDomNode, domNode, domNodeUpper);
          yIndexUpper--;
          domNodeUpper = domNode;
        }
      }
      var swapped = false;
      if (xIndexLower < xIndexUpper && yIndexLower < yIndexUpper) {
        var xKidLower = xKids[xIndexLower];
        var yKidLower = yKids[yIndexLower];
        var xKidUpper = xKids[xIndexUpper];
        var yKidUpper = yKids[yIndexUpper];
        var xKeyLower = xKidLower.a;
        var yKeyLower = yKidLower.a;
        var xKeyUpper = xKidUpper.a;
        var yKeyUpper = yKidUpper.a;
        if (xKeyLower === yKeyUpper) {
          var diffReturn = _VirtualDom_diffHelp(xKidLower.b, yKidUpper.b, eventNode, tNode.s[yKeyUpper]);
          xIndexLower++;
          yIndexUpper--;
          _VirtualDom_moveBefore(parentDomNode, diffReturn.r, domNodeUpper);
          handleDiffReturn(diffReturn, true);
          swapped = true;
        }
        if (xKeyUpper === yKeyLower) {
          var diffReturn = _VirtualDom_diffHelp(xKidUpper.b, yKidLower.b, eventNode, tNode.s[yKeyLower]);
          yIndexLower++;
          xIndexUpper--;
          _VirtualDom_moveAfter(parentDomNode, diffReturn.r, domNodeLower);
          handleDiffReturn(diffReturn, false);
          swapped = true;
        }
      }
      if (!swapped) {
        break;
      }
    }
    for (; yIndexLower <= yIndexUpper; yIndexLower++) {
      var yKid = yKids[yIndexLower];
      var yKey = yKid.a;
      var y = yKid.b;
      if (yKey in xKidsMap) {
        var x = xKidsMap[yKey];
        var diffReturn = _VirtualDom_diffHelp(x, y, eventNode, tNode.s[yKey]);
        _VirtualDom_moveAfter(parentDomNode, diffReturn.r, domNodeLower);
        handleDiffReturn(diffReturn, false);
      } else {
        var childTNode = _VirtualDom_createTNode(void 0);
        var domNode = _VirtualDom_render(y, eventNode, childTNode);
        tNode.s[yKey] = childTNode;
        _VirtualDom_insertAfter(parentDomNode, domNode, domNodeLower);
        domNodeLower = domNode;
      }
    }
    for (; xIndexLower <= xIndexUpper; xIndexLower++) {
      var xKid = xKids[xIndexLower];
      var xKey = xKid.a;
      if (!(xKey in yKidsMap)) {
        _VirtualDom_remove(tNode.s[xKid.a].r);
        delete tNode.s[xKid.a];
      }
    }
    return translated;
  }
  var _VirtualDom_POSTFIX = "_elmW6BL";
  function _VirtualDom_applyPatches(rootDomNode, oldVirtualNode, newVirtualNode, eventNode) {
    var tNode = rootDomNode.elmTree;
    var diffReturn = _VirtualDom_diffHelp(oldVirtualNode, newVirtualNode, eventNode, tNode);
    var newDomNode = diffReturn.r;
    if (newDomNode !== rootDomNode) {
      delete rootDomNode.elmTree;
      newDomNode.elmTree = tNode;
    }
    return newDomNode;
  }
  function _VirtualDom_applyPatchRedraw(x, y, eventNode, tNode) {
    var domNode = tNode.r;
    var parentNode = domNode.parentNode;
    var isTextNode = domNode.nodeType === 3;
    var newNode = _VirtualDom_render(y, eventNode, tNode);
    if (parentNode) {
      parentNode.replaceChild(newNode, domNode);
      return {
        r: newNode,
        u: isTextNode && domNode.data !== x.a,
        v: false
      };
    } else {
      return {
        r: newNode,
        u: isTextNode,
        v: true
      };
    }
  }
  var _VirtualDom_camelCaseBoolProperties = {
    novalidate: "noValidate",
    readonly: "readOnly",
    ismap: "isMap"
  };
  var _VirtualDom_markerProperty = "data-elm";
  function _VirtualDom_virtualize(node) {
    if (node === _VirtualDom_doc) {
      node = _VirtualDom_doc.body;
    }
    if (node.elmTree) {
      console.error("node.elmTree already exists:", node.elmTree, node);
      throw new Error("node.elmTree already exists!");
    }
    var tNode = _VirtualDom_createTNode(node);
    var vNode = _VirtualDom_virtualizeHelp(node, tNode) || _VirtualDom_text("");
    node.elmTree = tNode;
    return vNode;
  }
  function _VirtualDom_virtualizeHelp(node, tNode) {
    if (node.nodeType === 3) {
      return _VirtualDom_text(node.textContent);
    }
    if (node.nodeType !== 1) {
      return void 0;
    }
    var tag = node.localName;
    var attrList = _List_Nil;
    var attrs = node.attributes;
    for (var i = attrs.length; i--; ) {
      var attr = attrs[i];
      var name = attr.name;
      var value = attr.value;
      if (name === "style") {
        var parts = value.split(";");
        for (var j = parts.length; j--; ) {
          var part = parts[j];
          var index = part.indexOf(":");
          if (index !== -1) {
            var cssKey = part.slice(0, index).trim();
            var cssValue = part.slice(index + 1).trim();
            attrList = _List_Cons(A2(_VirtualDom_style, cssKey, cssValue), attrList);
          }
        }
        continue;
      }
      var namespaceURI = attr.namespaceURI;
      var propertyName = _VirtualDom_camelCaseBoolProperties[name] || name;
      var propertyValue = node[propertyName];
      attrList = _List_Cons(
        // `Html.Attributes.value` sets the `.value` property to a string, because that’s the
        // only way to set the value of an input element. The `.value` property has no corresponding
        // attribute; the `value` attribute maps to the `.defaultValue` property. But when serializing,
        // the most likely way to do it is to serialize the `.value` property to the `value` attribute.
        name === "value" ? A2(_VirtualDom_property, name, value) : (
          // Try to guess if the attribute comes from one of the functions
          // implemented using `boolProperty` in `Html.Attributes`.
          // See `Html.Attributes.spellcheck` for that exception.
          typeof propertyValue === "boolean" && name !== "spellcheck" ? A2(_VirtualDom_property, propertyName, propertyValue) : (
            // Otherwise, guess that it is an attribute. The user might have used `Html.Attributes.property`,
            // but there’s no way for us to know that.
            namespaceURI ? A3(_VirtualDom_attributeNS, namespaceURI, name, value) : A2(_VirtualDom_attribute, name, value)
          )
        ),
        attrList
      );
    }
    var namespace = node.namespaceURI === "http://www.w3.org/1999/xhtml" ? void 0 : node.namespaceURI;
    var kidList = [];
    if (node.localName === "textarea") {
      attrList = _List_Cons(
        A2(_VirtualDom_property, "value", node.value),
        attrList
      );
    } else {
      for (var kids = node.childNodes, len = kids.length, i = 0; i < len; i++) {
        var kid = kids[i];
        if (kid.nodeType === 1 && !kid.hasAttribute(_VirtualDom_markerProperty)) {
          continue;
        }
        var childTNode = _VirtualDom_createTNode(kid);
        var kidNode = _VirtualDom_virtualizeHelp(kid, childTNode);
        if (kidNode) {
          var length = kidList.push(kidNode);
          tNode.s[length - 1] = childTNode;
        }
      }
      if (_VirtualDom_divertHrefToApp && node.localName === "a") {
        node.addEventListener("click", _VirtualDom_divertHrefToApp(node));
      }
    }
    return {
      $: 1,
      c: tag,
      d: _VirtualDom_organizeFacts(attrList),
      e: kidList,
      f: namespace,
      b: 0
    };
  }
  function _VirtualDom_upkey(node, keyedNode, tNode) {
    var kids = node.e;
    var keyedKids = keyedNode.e;
    var len = kids.length;
    var keyedLen = keyedKids.length;
    var newKeyedKids = new Array(len);
    var newKidsMap = /* @__PURE__ */ Object.create(null);
    var newChildren = /* @__PURE__ */ Object.create(null);
    for (var i = 0; i < len; i++) {
      var kid = kids[i];
      var key;
      if (i < keyedLen) {
        key = keyedKids[i].a;
      } else {
        key = i + _VirtualDom_POSTFIX;
        while (key in newKidsMap) {
          key += _VirtualDom_POSTFIX;
        }
      }
      newKeyedKids[i] = _Utils_Tuple2(key, kid);
      newKidsMap[key] = kid;
      newChildren[key] = tNode.s[i];
    }
    tNode.s = newChildren;
    return {
      $: 2,
      c: node.c,
      d: node.d,
      e: newKeyedKids,
      t: newKidsMap,
      f: node.f,
      b: node.b
    };
  }
  function _VirtualDom_dekey(keyedNode, tNode) {
    var keyedKids = keyedNode.e;
    var len = keyedKids.length;
    var kids = new Array(len);
    var newChildren = /* @__PURE__ */ Object.create(null);
    for (var i = 0; i < len; i++) {
      var keyedKid = keyedKids[i];
      kids[i] = keyedKid.b;
      newChildren[i] = tNode.s[keyedKid.a];
    }
    tNode.s = newChildren;
    return {
      $: 1,
      c: keyedNode.c,
      d: keyedNode.d,
      e: kids,
      f: keyedNode.f,
      b: keyedNode.b
    };
  }
  var _Debugger_element;
  var _Browser_element = _Debugger_element || F4(function(impl, flagDecoder, debugMetadata, args) {
    return _Platform_initialize(
      flagDecoder,
      args,
      impl.f5,
      impl.g5,
      impl.gY,
      function(sendToApp, initialModel) {
        var view = impl.g9;
        var domNode = args["node"];
        var currNode = _VirtualDom_virtualize(domNode);
        return _Browser_makeAnimator(initialModel, function(model) {
          var nextNode = view(model);
          var patches = _VirtualDom_diff(currNode, nextNode);
          domNode = _VirtualDom_applyPatches(domNode, currNode, patches, sendToApp);
          currNode = nextNode;
        });
      }
    );
  });
  var _Debugger_document;
  var _Browser_document = _Debugger_document || F4(function(impl, flagDecoder, debugMetadata, args) {
    return _Platform_initialize(
      flagDecoder,
      args,
      impl.f5,
      impl.g5,
      impl.gY,
      function(sendToApp, initialModel) {
        var divertHrefToApp = impl.dH && impl.dH(sendToApp);
        var view = impl.g9;
        var title = _VirtualDom_doc.title;
        var bodyNode = _VirtualDom_doc.body;
        _VirtualDom_divertHrefToApp = divertHrefToApp;
        var currNode = _VirtualDom_virtualize(bodyNode);
        _VirtualDom_divertHrefToApp = 0;
        return _Browser_makeAnimator(initialModel, function(model) {
          _VirtualDom_divertHrefToApp = divertHrefToApp;
          var doc = view(model);
          var nextNode = _VirtualDom_node("body")(_List_Nil)(doc.d0);
          var patches = _VirtualDom_diff(currNode, nextNode);
          bodyNode = _VirtualDom_applyPatches(bodyNode, currNode, patches, sendToApp);
          currNode = nextNode;
          _VirtualDom_divertHrefToApp = 0;
          title !== doc.g3 && (_VirtualDom_doc.title = title = doc.g3);
        });
      }
    );
  });
  var _Browser_requestAnimationFrame_queue = {};
  var _Browser_inAnimationFrame = false;
  var _Browser_pendingAnimationFrame = false;
  var _Browser_requestAnimationFrame_id = 0;
  function _Browser_requestAnimationFrame(callback) {
    var id = _Browser_requestAnimationFrame_id;
    _Browser_requestAnimationFrame_id++;
    _Browser_requestAnimationFrame_queue[id] = callback;
    if (!_Browser_pendingAnimationFrame) {
      _Browser_pendingAnimationFrame = true;
      _Browser_requestAnimationFrame_raw(function() {
        _Browser_pendingAnimationFrame = false;
        _Browser_inAnimationFrame = true;
        var maxId = _Browser_requestAnimationFrame_id;
        for (var id2 in _Browser_requestAnimationFrame_queue) {
          if (id2 >= maxId) {
            break;
          }
          var callback2 = _Browser_requestAnimationFrame_queue[id2];
          delete _Browser_requestAnimationFrame_queue[id2];
          callback2();
        }
        _Browser_inAnimationFrame = false;
      });
    }
    return id;
  }
  var _Browser_requestAnimationFrame_raw = typeof requestAnimationFrame !== "undefined" ? requestAnimationFrame : function(callback) {
    return setTimeout(callback, 1e3 / 60);
  };
  function _Browser_makeAnimator(model, draw) {
    var drawing = false;
    var pendingFrame = false;
    var pendingSync = false;
    function drawHelp() {
      if (drawing) {
        pendingSync = true;
        return;
      }
      pendingFrame = false;
      pendingSync = false;
      drawing = true;
      draw(model);
      drawing = false;
      if (pendingSync) {
        drawHelp();
      }
    }
    function updateIfNeeded() {
      if (pendingFrame) {
        drawHelp();
      }
    }
    drawHelp();
    return function(nextModel, isSync) {
      model = nextModel;
      if (isSync || _Browser_inAnimationFrame) {
        drawHelp();
      } else if (!pendingFrame) {
        pendingFrame = true;
        _Browser_requestAnimationFrame(updateIfNeeded);
      }
    };
  }
  var _Browser_go = F2(function(key, n) {
    return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function() {
      n && history.go(n);
      key();
    }));
  });
  var _Browser_pushUrl = F2(function(key, url) {
    return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function() {
      history.pushState({}, "", url);
      key();
    }));
  });
  var _Browser_replaceUrl = F2(function(key, url) {
    return A2($elm$core$Task$perform, $elm$core$Basics$never, _Scheduler_binding(function() {
      history.replaceState({}, "", url);
      key();
    }));
  });
  var _Browser_fakeNode = { addEventListener: function() {
  }, removeEventListener: function() {
  } };
  var _Browser_doc = typeof document !== "undefined" ? document : _Browser_fakeNode;
  var _Browser_window = typeof window !== "undefined" ? window : _Browser_fakeNode;
  var _Browser_on = F3(function(node, eventName, sendToSelf) {
    return _Scheduler_spawn(_Scheduler_binding(function(callback) {
      function handler(event) {
        _Scheduler_rawSpawn(sendToSelf(event));
      }
      node.addEventListener(eventName, handler, _VirtualDom_passiveSupported && { passive: true });
      return function() {
        node.removeEventListener(eventName, handler);
      };
    }));
  });
  var _Browser_decodeEvent = F2(function(decoder, event) {
    var result = _Json_runHelp(decoder, event);
    return $elm$core$Result$isOk(result) ? $elm$core$Maybe$Just(result.a) : $elm$core$Maybe$Nothing;
  });
  function _Browser_withNode(id, doStuff) {
    return _Scheduler_binding(function(callback) {
      _Browser_requestAnimationFrame(function() {
        var node = document.getElementById(id);
        callback(
          node ? _Scheduler_succeed(doStuff(node)) : _Scheduler_fail($elm$browser$Browser$Dom$NotFound(id))
        );
      });
    });
  }
  function _Browser_withWindow(doStuff) {
    return _Scheduler_binding(function(callback) {
      _Browser_requestAnimationFrame(function() {
        callback(_Scheduler_succeed(doStuff()));
      });
    });
  }
  var _Browser_call = F2(function(functionName, id) {
    return _Browser_withNode(id, function(node) {
      node[functionName]();
      return _Utils_Tuple0;
    });
  });
  function _Browser_getScene() {
    var body = _Browser_doc.body;
    var elem = _Browser_doc.documentElement;
    return {
      cW: Math.max(body.scrollWidth, body.offsetWidth, elem.scrollWidth, elem.offsetWidth, elem.clientWidth),
      cc: Math.max(body.scrollHeight, body.offsetHeight, elem.scrollHeight, elem.offsetHeight, elem.clientHeight)
    };
  }
  var _Browser_setViewport = F2(function(x, y) {
    return _Browser_withWindow(function() {
      _Browser_window.scroll(x, y);
      return _Utils_Tuple0;
    });
  });
  function _Browser_getViewportOf(id) {
    return _Browser_withNode(id, function(node) {
      return {
        e7: {
          cW: node.scrollWidth,
          cc: node.scrollHeight
        },
        ha: {
          cX: node.scrollLeft,
          cY: node.scrollTop,
          cW: node.clientWidth,
          cc: node.clientHeight
        }
      };
    });
  }
  var _Browser_setViewportOf = F3(function(id, x, y) {
    return _Browser_withNode(id, function(node) {
      node.scrollLeft = x;
      node.scrollTop = y;
      return _Utils_Tuple0;
    });
  });
  function _Browser_getElement(id) {
    return _Browser_withNode(id, function(node) {
      var rect = node.getBoundingClientRect();
      var x = _Browser_window.pageXOffset;
      var y = _Browser_window.pageYOffset;
      return {
        e7: _Browser_getScene(),
        ha: {
          cX: x,
          cY: y,
          cW: _Browser_doc.documentElement.clientWidth,
          cc: _Browser_doc.documentElement.clientHeight
        },
        ef: {
          cX: x + rect.left,
          cY: y + rect.top,
          cW: rect.width,
          cc: rect.height
        }
      };
    });
  }
  console.info("Using elm-janitor/browser@e694a49 instead of elm/browser@1.0.2");
  var _Http_toTask = F3(function(router, toTask, request) {
    return _Scheduler_binding(function(callback) {
      function done(response) {
        callback(toTask(request.fV.a(response)));
      }
      var xhr = new XMLHttpRequest();
      xhr.addEventListener("error", function() {
        done($elm$http$Http$NetworkError_);
      });
      xhr.addEventListener("timeout", function() {
        done($elm$http$Http$Timeout_);
      });
      xhr.addEventListener("load", function() {
        done(_Http_toResponse(request.fV.b, xhr));
      });
      $elm$core$Maybe$isJust(request.g4) && _Http_track(router, xhr, request.g4.a);
      try {
        xhr.open(request.eJ, request.ft, true);
      } catch (e) {
        return done($elm$http$Http$BadUrl_(request.ft));
      }
      _Http_configureRequest(xhr, request);
      request.d0.a && xhr.setRequestHeader("Content-Type", request.d0.a);
      xhr.send(request.d0.b);
      return function() {
        xhr.c = true;
        xhr.abort();
      };
    });
  });
  function _Http_configureRequest(xhr, request) {
    for (var headers = request.es; headers.b; headers = headers.b) {
      xhr.setRequestHeader(headers.a.a, headers.a.b);
    }
    xhr.timeout = request.fo.a || 0;
    xhr.responseType = request.fV.d;
    xhr.withCredentials = request.fB;
  }
  function _Http_toResponse(toBody, xhr) {
    return A2(
      200 <= xhr.status && xhr.status < 300 ? $elm$http$Http$GoodStatus_ : $elm$http$Http$BadStatus_,
      _Http_toMetadata(xhr),
      toBody(xhr.response)
    );
  }
  function _Http_toMetadata(xhr) {
    return {
      ft: xhr.responseURL,
      gW: xhr.status,
      gX: xhr.statusText,
      es: _Http_parseHeaders(xhr.getAllResponseHeaders())
    };
  }
  function _Http_parseHeaders(rawHeaders) {
    if (!rawHeaders) {
      return $elm$core$Dict$empty;
    }
    var headers = $elm$core$Dict$empty;
    var headerPairs = rawHeaders.split("\r\n");
    for (var i = headerPairs.length; i--; ) {
      var headerPair = headerPairs[i];
      var index = headerPair.indexOf(": ");
      if (index > 0) {
        var key = headerPair.substring(0, index);
        var value = headerPair.substring(index + 2);
        headers = A3($elm$core$Dict$update, key, function(oldValue) {
          return $elm$core$Maybe$Just(
            $elm$core$Maybe$isJust(oldValue) ? value + ", " + oldValue.a : value
          );
        }, headers);
      }
    }
    return headers;
  }
  var _Http_expect = F3(function(type, toBody, toValue) {
    return {
      $: 0,
      d: type,
      b: toBody,
      a: toValue
    };
  });
  var _Http_mapExpect = F2(function(func, expect) {
    return {
      $: 0,
      d: expect.d,
      b: expect.b,
      a: function(x) {
        return func(expect.a(x));
      }
    };
  });
  var _Http_emptyBody = { $: 0 };
  var _Http_pair = F2(function(a, b) {
    return { $: 0, a, b };
  });
  var _Http_bytesToBlob = F2(function(mime, bytes) {
    return new Blob([bytes], { type: mime });
  });
  function _Http_track(router, xhr, tracker) {
    xhr.upload.addEventListener("progress", function(event) {
      if (xhr.c) {
        return;
      }
      _Scheduler_rawSpawn(A2($elm$core$Platform$sendToSelf, router, _Utils_Tuple2(tracker, $elm$http$Http$Sending({
        gQ: event.loaded,
        cK: event.total
      }))));
    });
    xhr.addEventListener("progress", function(event) {
      if (xhr.c) {
        return;
      }
      _Scheduler_rawSpawn(A2($elm$core$Platform$sendToSelf, router, _Utils_Tuple2(tracker, $elm$http$Http$Receiving({
        gE: event.loaded,
        cK: event.lengthComputable ? $elm$core$Maybe$Just(event.total) : $elm$core$Maybe$Nothing
      }))));
    });
  }
  var _Bitwise_and = F2(function(a, b) {
    return a & b;
  });
  var _Bitwise_or = F2(function(a, b) {
    return a | b;
  });
  var _Bitwise_xor = F2(function(a, b) {
    return a ^ b;
  });
  var _Bitwise_shiftLeftBy = F2(function(offset, a) {
    return a << offset;
  });
  var _Bitwise_shiftRightBy = F2(function(offset, a) {
    return a >> offset;
  });
  var _Bitwise_shiftRightZfBy = F2(function(offset, a) {
    return a >>> offset;
  });
  var _Parser_isSubString = F5(function(smallString, offset, row, col, bigString) {
    var smallLength = smallString.length;
    var isGood = offset + smallLength <= bigString.length;
    for (var i = 0; isGood && i < smallLength; ) {
      var code = bigString.charCodeAt(offset);
      isGood = smallString[i++] === bigString[offset++] && (code === 10 ? (row++, col = 1) : (col++, (code & 63488) === 55296 ? smallString[i++] === bigString[offset++] : 1));
    }
    return _Utils_Tuple3(isGood ? offset : -1, row, col);
  });
  var _Parser_isSubChar = F3(function(predicate, offset, string) {
    return string.length <= offset ? -1 : (string.charCodeAt(offset) & 63488) === 55296 ? predicate(_Utils_chr(string.substr(offset, 2))) ? offset + 2 : -1 : predicate(_Utils_chr(string[offset])) ? string[offset] === "\n" ? -2 : offset + 1 : -1;
  });
  var _Parser_isAsciiCode = F3(function(code, offset, string) {
    return string.charCodeAt(offset) === code;
  });
  var _Parser_chompBase10 = F2(function(offset, string) {
    for (; offset < string.length; offset++) {
      var code = string.charCodeAt(offset);
      if (code < 48 || 57 < code) {
        return offset;
      }
    }
    return offset;
  });
  var _Parser_consumeBase = F3(function(base, offset, string) {
    for (var total = 0; offset < string.length; offset++) {
      var digit = string.charCodeAt(offset) - 48;
      if (digit < 0 || base <= digit) break;
      total = base * total + digit;
    }
    return _Utils_Tuple2(offset, total);
  });
  var _Parser_consumeBase16 = F2(function(offset, string) {
    for (var total = 0; offset < string.length; offset++) {
      var code = string.charCodeAt(offset);
      if (48 <= code && code <= 57) {
        total = 16 * total + code - 48;
      } else if (65 <= code && code <= 70) {
        total = 16 * total + code - 55;
      } else if (97 <= code && code <= 102) {
        total = 16 * total + code - 87;
      } else {
        break;
      }
    }
    return _Utils_Tuple2(offset, total);
  });
  var _Parser_findSubString = F5(function(smallString, offset, row, col, bigString) {
    var index = bigString.indexOf(smallString, offset);
    var target = index < 0 ? bigString.length : index + smallString.length;
    while (offset < target) {
      var code = bigString.charCodeAt(offset++);
      code === 10 ? (col = 1, row++) : (col++, (code & 63488) === 55296 && offset++);
    }
    return _Utils_Tuple3(index < 0 ? -1 : target, row, col);
  });
  var $elm$core$List$cons = _List_cons;
  var $elm$core$Elm$JsArray$foldr = _JsArray_foldr;
  var $elm$core$Array$foldr = F3(
    function(func, baseCase, _v0) {
      var tree = _v0.c;
      var tail = _v0.d;
      var helper = F2(
        function(node, acc) {
          if (!node.$) {
            var subTree = node.a;
            return A3($elm$core$Elm$JsArray$foldr, helper, acc, subTree);
          } else {
            var values = node.a;
            return A3($elm$core$Elm$JsArray$foldr, func, acc, values);
          }
        }
      );
      return A3(
        $elm$core$Elm$JsArray$foldr,
        helper,
        A3($elm$core$Elm$JsArray$foldr, func, baseCase, tail),
        tree
      );
    }
  );
  var $elm$core$Dict$foldr = F3(
    function(func, acc, t) {
      foldr:
        while (true) {
          if (t.$ === -2) {
            return acc;
          } else {
            var key = t.b;
            var value = t.c;
            var left = t.d;
            var right = t.e;
            var $temp$func = func, $temp$acc = A3(
              func,
              key,
              value,
              A3($elm$core$Dict$foldr, func, acc, right)
            ), $temp$t = left;
            func = $temp$func;
            acc = $temp$acc;
            t = $temp$t;
            continue foldr;
          }
        }
    }
  );
  var $elm$core$Dict$toList = function(dict) {
    return A3(
      $elm$core$Dict$foldr,
      F3(
        function(key, value, list) {
          return A2(
            $elm$core$List$cons,
            _Utils_Tuple2(key, value),
            list
          );
        }
      ),
      _List_Nil,
      dict
    );
  };
  var $elm$core$Basics$EQ = 1;
  var $elm$core$Basics$GT = 2;
  var $elm$core$Basics$LT = 0;
  var $elm$core$Result$Err = function(a) {
    return { $: 1, a };
  };
  var $elm$json$Json$Decode$Failure = F2(
    function(a, b) {
      return { $: 3, a, b };
    }
  );
  var $elm$json$Json$Decode$Field = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $elm$json$Json$Decode$Index = F2(
    function(a, b) {
      return { $: 1, a, b };
    }
  );
  var $elm$core$Result$Ok = function(a) {
    return { $: 0, a };
  };
  var $elm$json$Json$Decode$OneOf = function(a) {
    return { $: 2, a };
  };
  var $elm$core$Maybe$Just = function(a) {
    return { $: 0, a };
  };
  var $elm$core$Maybe$Nothing = { $: 1 };
  var $elm$core$String$all = _String_all;
  var $elm$core$Basics$append = _Utils_append;
  var $elm$json$Json$Encode$encode = _Json_encode;
  var $elm$core$String$fromInt = _String_fromNumber;
  var $elm$core$String$join = F2(
    function(sep, chunks) {
      return A2(
        _String_join,
        sep,
        _List_toArray(chunks)
      );
    }
  );
  var $elm$core$String$split = F2(
    function(sep, string) {
      return _List_fromArray(
        A2(_String_split, sep, string)
      );
    }
  );
  var $elm$json$Json$Decode$indent = function(str) {
    return A2(
      $elm$core$String$join,
      "\n    ",
      A2($elm$core$String$split, "\n", str)
    );
  };
  var $elm$core$List$foldl = F3(
    function(func, acc, list) {
      foldl:
        while (true) {
          if (!list.b) {
            return acc;
          } else {
            var x = list.a;
            var xs = list.b;
            var $temp$func = func, $temp$acc = A2(func, x, acc), $temp$list = xs;
            func = $temp$func;
            acc = $temp$acc;
            list = $temp$list;
            continue foldl;
          }
        }
    }
  );
  var $elm$core$List$length = function(xs) {
    return A3(
      $elm$core$List$foldl,
      F2(
        function(_v0, i) {
          return i + 1;
        }
      ),
      0,
      xs
    );
  };
  var $elm$core$List$map2 = _List_map2;
  var $elm$core$List$rangeHelp = F3(
    function(lo, hi, list) {
      rangeHelp:
        while (true) {
          if (_Utils_cmp(lo, hi) < 1) {
            var $temp$lo = lo, $temp$hi = hi - 1, $temp$list = A2($elm$core$List$cons, hi, list);
            lo = $temp$lo;
            hi = $temp$hi;
            list = $temp$list;
            continue rangeHelp;
          } else {
            return list;
          }
        }
    }
  );
  var $elm$core$List$range = F2(
    function(lo, hi) {
      return A3($elm$core$List$rangeHelp, lo, hi, _List_Nil);
    }
  );
  var $elm$core$List$indexedMap = F2(
    function(f, xs) {
      return A3(
        $elm$core$List$map2,
        f,
        A2(
          $elm$core$List$range,
          0,
          $elm$core$List$length(xs) - 1
        ),
        xs
      );
    }
  );
  var $elm$core$Basics$eq = _Utils_equal;
  var $elm$core$Basics$neq = _Utils_notEqual;
  var $elm$core$Char$toLower = _Char_toLower;
  var $elm$core$Char$toUpper = _Char_toUpper;
  var $elm$core$Char$isLower = function(_char) {
    return _Utils_eq(
      _char,
      $elm$core$Char$toLower(_char)
    ) && !_Utils_eq(
      _char,
      $elm$core$Char$toUpper(_char)
    );
  };
  var $elm$core$Char$isUpper = function(_char) {
    return _Utils_eq(
      _char,
      $elm$core$Char$toUpper(_char)
    ) && !_Utils_eq(
      _char,
      $elm$core$Char$toLower(_char)
    );
  };
  var $elm$core$Char$isAlpha = function(_char) {
    return $elm$core$Char$isLower(_char) || $elm$core$Char$isUpper(_char);
  };
  var $elm$core$Char$toCode = _Char_toCode;
  var $elm$core$Char$isDigit = function(_char) {
    var code = $elm$core$Char$toCode(_char);
    return code <= 57 && 48 <= code;
  };
  var $elm$core$Char$isAlphaNum = function(_char) {
    return $elm$core$Char$isLower(_char) || ($elm$core$Char$isUpper(_char) || $elm$core$Char$isDigit(_char));
  };
  var $elm$core$List$reverse = function(list) {
    return A3($elm$core$List$foldl, $elm$core$List$cons, _List_Nil, list);
  };
  var $elm$core$String$uncons = _String_uncons;
  var $elm$json$Json$Decode$errorOneOf = F2(
    function(i, error) {
      return "\n\n(" + ($elm$core$String$fromInt(i + 1) + (") " + $elm$json$Json$Decode$indent(
        $elm$json$Json$Decode$errorToString(error)
      )));
    }
  );
  var $elm$json$Json$Decode$errorToString = function(error) {
    return A2($elm$json$Json$Decode$errorToStringHelp, error, _List_Nil);
  };
  var $elm$json$Json$Decode$errorToStringHelp = F2(
    function(error, context) {
      errorToStringHelp:
        while (true) {
          switch (error.$) {
            case 0:
              var f = error.a;
              var err = error.b;
              var isSimple = (function() {
                var _v1 = $elm$core$String$uncons(f);
                if (_v1.$ === 1) {
                  return false;
                } else {
                  var _v2 = _v1.a;
                  var _char = _v2.a;
                  var rest = _v2.b;
                  return $elm$core$Char$isAlpha(_char) && A2($elm$core$String$all, $elm$core$Char$isAlphaNum, rest);
                }
              })();
              var fieldName = isSimple ? "." + f : "['" + (f + "']");
              var $temp$error = err, $temp$context = A2($elm$core$List$cons, fieldName, context);
              error = $temp$error;
              context = $temp$context;
              continue errorToStringHelp;
            case 1:
              var i = error.a;
              var err = error.b;
              var indexName = "[" + ($elm$core$String$fromInt(i) + "]");
              var $temp$error = err, $temp$context = A2($elm$core$List$cons, indexName, context);
              error = $temp$error;
              context = $temp$context;
              continue errorToStringHelp;
            case 2:
              var errors = error.a;
              if (!errors.b) {
                return "Ran into a Json.Decode.oneOf with no possibilities" + (function() {
                  if (!context.b) {
                    return "!";
                  } else {
                    return " at json" + A2(
                      $elm$core$String$join,
                      "",
                      $elm$core$List$reverse(context)
                    );
                  }
                })();
              } else {
                if (!errors.b.b) {
                  var err = errors.a;
                  var $temp$error = err, $temp$context = context;
                  error = $temp$error;
                  context = $temp$context;
                  continue errorToStringHelp;
                } else {
                  var starter = (function() {
                    if (!context.b) {
                      return "Json.Decode.oneOf";
                    } else {
                      return "The Json.Decode.oneOf at json" + A2(
                        $elm$core$String$join,
                        "",
                        $elm$core$List$reverse(context)
                      );
                    }
                  })();
                  var introduction = starter + (" failed in the following " + ($elm$core$String$fromInt(
                    $elm$core$List$length(errors)
                  ) + " ways:"));
                  return A2(
                    $elm$core$String$join,
                    "\n\n",
                    A2(
                      $elm$core$List$cons,
                      introduction,
                      A2($elm$core$List$indexedMap, $elm$json$Json$Decode$errorOneOf, errors)
                    )
                  );
                }
              }
            default:
              var msg = error.a;
              var json = error.b;
              var introduction = (function() {
                if (!context.b) {
                  return "Problem with the given value:\n\n";
                } else {
                  return "Problem with the value at json" + (A2(
                    $elm$core$String$join,
                    "",
                    $elm$core$List$reverse(context)
                  ) + ":\n\n    ");
                }
              })();
              return introduction + ($elm$json$Json$Decode$indent(
                A2($elm$json$Json$Encode$encode, 4, json)
              ) + ("\n\n" + msg));
          }
        }
    }
  );
  var $elm$core$Array$branchFactor = 32;
  var $elm$core$Array$Array_elm_builtin = F4(
    function(a, b, c, d) {
      return { $: 0, a, b, c, d };
    }
  );
  var $elm$core$Elm$JsArray$empty = _JsArray_empty;
  var $elm$core$Basics$ceiling = _Basics_ceiling;
  var $elm$core$Basics$logBase = F2(
    function(base, number) {
      return _Basics_log(number) / _Basics_log(base);
    }
  );
  var $elm$core$Array$shiftStep = $elm$core$Basics$ceiling(
    A2($elm$core$Basics$logBase, 2, $elm$core$Array$branchFactor)
  );
  var $elm$core$Array$empty = A4($elm$core$Array$Array_elm_builtin, 0, $elm$core$Array$shiftStep, $elm$core$Elm$JsArray$empty, $elm$core$Elm$JsArray$empty);
  var $elm$core$Elm$JsArray$initialize = _JsArray_initialize;
  var $elm$core$Array$Leaf = function(a) {
    return { $: 1, a };
  };
  var $elm$core$Basics$apL = F2(
    function(f, x) {
      return f(x);
    }
  );
  var $elm$core$Basics$apR = F2(
    function(x, f) {
      return f(x);
    }
  );
  var $elm$core$Basics$floor = _Basics_floor;
  var $elm$core$Elm$JsArray$length = _JsArray_length;
  var $elm$core$Basics$max = F2(
    function(x, y) {
      return _Utils_cmp(x, y) > 0 ? x : y;
    }
  );
  var $elm$core$Array$SubTree = function(a) {
    return { $: 0, a };
  };
  var $elm$core$Elm$JsArray$initializeFromList = _JsArray_initializeFromList;
  var $elm$core$Array$compressNodes = F2(
    function(nodes, acc) {
      compressNodes:
        while (true) {
          var _v0 = A2($elm$core$Elm$JsArray$initializeFromList, $elm$core$Array$branchFactor, nodes);
          var node = _v0.a;
          var remainingNodes = _v0.b;
          var newAcc = A2(
            $elm$core$List$cons,
            $elm$core$Array$SubTree(node),
            acc
          );
          if (!remainingNodes.b) {
            return $elm$core$List$reverse(newAcc);
          } else {
            var $temp$nodes = remainingNodes, $temp$acc = newAcc;
            nodes = $temp$nodes;
            acc = $temp$acc;
            continue compressNodes;
          }
        }
    }
  );
  var $elm$core$Array$treeFromBuilder = F2(
    function(nodeList, nodeListSize) {
      treeFromBuilder:
        while (true) {
          var newNodeSize = $elm$core$Basics$ceiling(nodeListSize / $elm$core$Array$branchFactor);
          if (newNodeSize === 1) {
            return A2($elm$core$Elm$JsArray$initializeFromList, $elm$core$Array$branchFactor, nodeList).a;
          } else {
            var $temp$nodeList = A2($elm$core$Array$compressNodes, nodeList, _List_Nil), $temp$nodeListSize = newNodeSize;
            nodeList = $temp$nodeList;
            nodeListSize = $temp$nodeListSize;
            continue treeFromBuilder;
          }
        }
    }
  );
  var $elm$core$Array$builderToArray = F2(
    function(reverseNodeList, builder) {
      if (!builder.y) {
        return A4(
          $elm$core$Array$Array_elm_builtin,
          $elm$core$Elm$JsArray$length(builder.A),
          $elm$core$Array$shiftStep,
          $elm$core$Elm$JsArray$empty,
          builder.A
        );
      } else {
        var treeLen = builder.y * $elm$core$Array$branchFactor;
        var depth = $elm$core$Basics$floor(
          A2($elm$core$Basics$logBase, $elm$core$Array$branchFactor, treeLen - 1)
        );
        var correctNodeList = reverseNodeList ? $elm$core$List$reverse(builder.C) : builder.C;
        var tree = A2($elm$core$Array$treeFromBuilder, correctNodeList, builder.y);
        return A4(
          $elm$core$Array$Array_elm_builtin,
          $elm$core$Elm$JsArray$length(builder.A) + treeLen,
          A2($elm$core$Basics$max, 5, depth * $elm$core$Array$shiftStep),
          tree,
          builder.A
        );
      }
    }
  );
  var $elm$core$Array$initializeHelp = F5(
    function(fn, fromIndex, len, nodeList, tail) {
      initializeHelp:
        while (true) {
          if (fromIndex < 0) {
            return A2(
              $elm$core$Array$builderToArray,
              false,
              { C: nodeList, y: len / $elm$core$Array$branchFactor | 0, A: tail }
            );
          } else {
            var leaf = $elm$core$Array$Leaf(
              A3($elm$core$Elm$JsArray$initialize, $elm$core$Array$branchFactor, fromIndex, fn)
            );
            var $temp$fn = fn, $temp$fromIndex = fromIndex - $elm$core$Array$branchFactor, $temp$len = len, $temp$nodeList = A2($elm$core$List$cons, leaf, nodeList), $temp$tail = tail;
            fn = $temp$fn;
            fromIndex = $temp$fromIndex;
            len = $temp$len;
            nodeList = $temp$nodeList;
            tail = $temp$tail;
            continue initializeHelp;
          }
        }
    }
  );
  var $elm$core$Array$initialize = F2(
    function(len, fn) {
      if (len <= 0) {
        return $elm$core$Array$empty;
      } else {
        var tailLen = len % $elm$core$Array$branchFactor;
        var tail = A3($elm$core$Elm$JsArray$initialize, tailLen, len - tailLen, fn);
        var initialFromIndex = len - tailLen - $elm$core$Array$branchFactor;
        return A5($elm$core$Array$initializeHelp, fn, initialFromIndex, len, _List_Nil, tail);
      }
    }
  );
  var $elm$core$Result$isOk = function(result) {
    if (!result.$) {
      return true;
    } else {
      return false;
    }
  };
  var $elm$json$Json$Decode$andThen = _Json_andThen;
  var $elm$json$Json$Decode$bool = _Json_decodeBool;
  var $elm$core$Basics$composeR = F3(
    function(f, g, x) {
      return g(
        f(x)
      );
    }
  );
  var $elm$json$Json$Decode$map = _Json_map1;
  var $elm$json$Json$Decode$map2 = _Json_map2;
  var $elm$json$Json$Decode$succeed = _Json_succeed;
  var $elm$virtual_dom$VirtualDom$toHandlerInt = function(handler) {
    switch (handler.$) {
      case 0:
        return 0;
      case 1:
        return 1;
      case 2:
        return 2;
      default:
        return 3;
    }
  };
  var $elm$core$Basics$identity = function(x) {
    return x;
  };
  var $elm$browser$Browser$Dom$NotFound = $elm$core$Basics$identity;
  var $elm$url$Url$Url = F6(
    function(protocol, host, port_, path, query, fragment) {
      return { f$: fragment, ad: host, gw: path, gz: port_, gB: protocol, gD: query };
    }
  );
  var $elm$core$String$contains = _String_contains;
  var $elm$core$String$length = _String_length;
  var $elm$core$String$slice = _String_slice;
  var $elm$core$String$dropLeft = F2(
    function(n, string) {
      return n < 1 ? string : A3(
        $elm$core$String$slice,
        n,
        $elm$core$String$length(string),
        string
      );
    }
  );
  var $elm$core$String$indexes = _String_indexes;
  var $elm$core$String$isEmpty = function(string) {
    return string === "";
  };
  var $elm$core$String$left = F2(
    function(n, string) {
      return n < 1 ? "" : A3($elm$core$String$slice, 0, n, string);
    }
  );
  var $elm$core$String$toInt = _String_toInt;
  var $elm$url$Url$chompBeforePath = F5(
    function(protocol, path, params, frag, str) {
      if ($elm$core$String$isEmpty(str) || A2($elm$core$String$contains, "@", str)) {
        return $elm$core$Maybe$Nothing;
      } else {
        var _v0 = A2($elm$core$String$indexes, ":", str);
        if (!_v0.b) {
          return $elm$core$Maybe$Just(
            A6($elm$url$Url$Url, protocol, str, $elm$core$Maybe$Nothing, path, params, frag)
          );
        } else {
          if (!_v0.b.b) {
            var i = _v0.a;
            var _v1 = $elm$core$String$toInt(
              A2($elm$core$String$dropLeft, i + 1, str)
            );
            if (_v1.$ === 1) {
              return $elm$core$Maybe$Nothing;
            } else {
              var port_ = _v1;
              return $elm$core$Maybe$Just(
                A6(
                  $elm$url$Url$Url,
                  protocol,
                  A2($elm$core$String$left, i, str),
                  port_,
                  path,
                  params,
                  frag
                )
              );
            }
          } else {
            return $elm$core$Maybe$Nothing;
          }
        }
      }
    }
  );
  var $elm$url$Url$chompBeforeQuery = F4(
    function(protocol, params, frag, str) {
      if ($elm$core$String$isEmpty(str)) {
        return $elm$core$Maybe$Nothing;
      } else {
        var _v0 = A2($elm$core$String$indexes, "/", str);
        if (!_v0.b) {
          return A5($elm$url$Url$chompBeforePath, protocol, "/", params, frag, str);
        } else {
          var i = _v0.a;
          return A5(
            $elm$url$Url$chompBeforePath,
            protocol,
            A2($elm$core$String$dropLeft, i, str),
            params,
            frag,
            A2($elm$core$String$left, i, str)
          );
        }
      }
    }
  );
  var $elm$url$Url$chompBeforeFragment = F3(
    function(protocol, frag, str) {
      if ($elm$core$String$isEmpty(str)) {
        return $elm$core$Maybe$Nothing;
      } else {
        var _v0 = A2($elm$core$String$indexes, "?", str);
        if (!_v0.b) {
          return A4($elm$url$Url$chompBeforeQuery, protocol, $elm$core$Maybe$Nothing, frag, str);
        } else {
          var i = _v0.a;
          return A4(
            $elm$url$Url$chompBeforeQuery,
            protocol,
            $elm$core$Maybe$Just(
              A2($elm$core$String$dropLeft, i + 1, str)
            ),
            frag,
            A2($elm$core$String$left, i, str)
          );
        }
      }
    }
  );
  var $elm$url$Url$chompAfterProtocol = F2(
    function(protocol, str) {
      if ($elm$core$String$isEmpty(str)) {
        return $elm$core$Maybe$Nothing;
      } else {
        var _v0 = A2($elm$core$String$indexes, "#", str);
        if (!_v0.b) {
          return A3($elm$url$Url$chompBeforeFragment, protocol, $elm$core$Maybe$Nothing, str);
        } else {
          var i = _v0.a;
          return A3(
            $elm$url$Url$chompBeforeFragment,
            protocol,
            $elm$core$Maybe$Just(
              A2($elm$core$String$dropLeft, i + 1, str)
            ),
            A2($elm$core$String$left, i, str)
          );
        }
      }
    }
  );
  var $elm$core$String$startsWith = _String_startsWith;
  var $elm$url$Url$fromString = function(str) {
    return A2($elm$core$String$startsWith, "http://", str) ? A2(
      $elm$url$Url$chompAfterProtocol,
      0,
      A2($elm$core$String$dropLeft, 7, str)
    ) : A2($elm$core$String$startsWith, "https://", str) ? A2(
      $elm$url$Url$chompAfterProtocol,
      1,
      A2($elm$core$String$dropLeft, 8, str)
    ) : $elm$core$Maybe$Nothing;
  };
  var $elm$core$Basics$never = function(_v0) {
    never:
      while (true) {
        var nvr = _v0;
        var $temp$_v0 = nvr;
        _v0 = $temp$_v0;
        continue never;
      }
  };
  var $elm$core$Task$succeed = _Scheduler_succeed;
  var $elm$core$Task$init = $elm$core$Task$succeed(0);
  var $elm$core$List$foldrHelper = F4(
    function(fn, acc, ctr, ls) {
      if (!ls.b) {
        return acc;
      } else {
        var a = ls.a;
        var r1 = ls.b;
        if (!r1.b) {
          return A2(fn, a, acc);
        } else {
          var b = r1.a;
          var r2 = r1.b;
          if (!r2.b) {
            return A2(
              fn,
              a,
              A2(fn, b, acc)
            );
          } else {
            var c = r2.a;
            var r3 = r2.b;
            if (!r3.b) {
              return A2(
                fn,
                a,
                A2(
                  fn,
                  b,
                  A2(fn, c, acc)
                )
              );
            } else {
              var d = r3.a;
              var r4 = r3.b;
              var res = ctr > 500 ? A3(
                $elm$core$List$foldl,
                fn,
                acc,
                $elm$core$List$reverse(r4)
              ) : A4($elm$core$List$foldrHelper, fn, acc, ctr + 1, r4);
              return A2(
                fn,
                a,
                A2(
                  fn,
                  b,
                  A2(
                    fn,
                    c,
                    A2(fn, d, res)
                  )
                )
              );
            }
          }
        }
      }
    }
  );
  var $elm$core$List$foldr = F3(
    function(fn, acc, ls) {
      return A4($elm$core$List$foldrHelper, fn, acc, 0, ls);
    }
  );
  var $elm$core$List$map = F2(
    function(f, xs) {
      return A3(
        $elm$core$List$foldr,
        F2(
          function(x, acc) {
            return A2(
              $elm$core$List$cons,
              f(x),
              acc
            );
          }
        ),
        _List_Nil,
        xs
      );
    }
  );
  var $elm$core$Task$andThen = _Scheduler_andThen;
  var $elm$core$Task$map = F2(
    function(func, taskA) {
      return A2(
        $elm$core$Task$andThen,
        function(a) {
          return $elm$core$Task$succeed(
            func(a)
          );
        },
        taskA
      );
    }
  );
  var $elm$core$Task$map2 = F3(
    function(func, taskA, taskB) {
      return A2(
        $elm$core$Task$andThen,
        function(a) {
          return A2(
            $elm$core$Task$andThen,
            function(b) {
              return $elm$core$Task$succeed(
                A2(func, a, b)
              );
            },
            taskB
          );
        },
        taskA
      );
    }
  );
  var $elm$core$Task$sequence = function(tasks) {
    return A3(
      $elm$core$List$foldr,
      $elm$core$Task$map2($elm$core$List$cons),
      $elm$core$Task$succeed(_List_Nil),
      tasks
    );
  };
  var $elm$core$Platform$sendToApp = _Platform_sendToApp;
  var $elm$core$Task$spawnCmd = F2(
    function(router, _v0) {
      var task = _v0;
      return _Scheduler_spawn(
        A2(
          $elm$core$Task$andThen,
          $elm$core$Platform$sendToApp(router),
          task
        )
      );
    }
  );
  var $elm$core$Task$onEffects = F3(
    function(router, commands, state) {
      return A2(
        $elm$core$Task$map,
        function(_v0) {
          return 0;
        },
        $elm$core$Task$sequence(
          A2(
            $elm$core$List$map,
            $elm$core$Task$spawnCmd(router),
            commands
          )
        )
      );
    }
  );
  var $elm$core$Task$onSelfMsg = F3(
    function(_v0, _v1, _v2) {
      return $elm$core$Task$succeed(0);
    }
  );
  var $elm$core$Task$cmdMap = F2(
    function(tagger, _v0) {
      var task = _v0;
      return A2($elm$core$Task$map, tagger, task);
    }
  );
  _Platform_effectManagers["Task"] = _Platform_createManager($elm$core$Task$init, $elm$core$Task$onEffects, $elm$core$Task$onSelfMsg, $elm$core$Task$cmdMap);
  var $elm$core$Task$command = _Platform_leaf("Task");
  var $elm$core$Task$perform = F2(
    function(toMessage, task) {
      return $elm$core$Task$command(
        A2($elm$core$Task$map, toMessage, task)
      );
    }
  );
  var $elm$browser$Browser$element = _Browser_element;
  var $elm$json$Json$Decode$field = _Json_decodeField;
  var $author$project$Model$NotRequested = { $: 0 };
  var $author$project$Model$ResourceNotRequested = { $: 0 };
  var $author$project$Msg$ServerRespondedWithResource = function(a) {
    return { $: 2, a };
  };
  var $author$project$Msg$SetResponseLoading = { $: 13 };
  var $elm$core$Platform$Cmd$batch = _Platform_batch;
  var $elm$core$Dict$RBEmpty_elm_builtin = { $: -2 };
  var $elm$core$Dict$empty = $elm$core$Dict$RBEmpty_elm_builtin;
  var $elm$core$Set$empty = $elm$core$Dict$empty;
  var $elm$http$Http$BadStatus_ = F2(
    function(a, b) {
      return { $: 3, a, b };
    }
  );
  var $elm$http$Http$BadUrl_ = function(a) {
    return { $: 0, a };
  };
  var $elm$http$Http$GoodStatus_ = F2(
    function(a, b) {
      return { $: 4, a, b };
    }
  );
  var $elm$http$Http$NetworkError_ = { $: 2 };
  var $elm$http$Http$Receiving = function(a) {
    return { $: 1, a };
  };
  var $elm$http$Http$Sending = function(a) {
    return { $: 0, a };
  };
  var $elm$http$Http$Timeout_ = { $: 1 };
  var $elm$core$Maybe$isJust = function(maybe) {
    if (!maybe.$) {
      return true;
    } else {
      return false;
    }
  };
  var $elm$core$Platform$sendToSelf = _Platform_sendToSelf;
  var $elm$core$Basics$compare = _Utils_compare;
  var $elm$core$Dict$get = F2(
    function(targetKey, dict) {
      get:
        while (true) {
          if (dict.$ === -2) {
            return $elm$core$Maybe$Nothing;
          } else {
            var key = dict.b;
            var value = dict.c;
            var left = dict.d;
            var right = dict.e;
            var _v1 = A2($elm$core$Basics$compare, targetKey, key);
            switch (_v1) {
              case 0:
                var $temp$targetKey = targetKey, $temp$dict = left;
                targetKey = $temp$targetKey;
                dict = $temp$dict;
                continue get;
              case 1:
                return $elm$core$Maybe$Just(value);
              default:
                var $temp$targetKey = targetKey, $temp$dict = right;
                targetKey = $temp$targetKey;
                dict = $temp$dict;
                continue get;
            }
          }
        }
    }
  );
  var $elm$core$Dict$RBNode_elm_builtin = F5(
    function(a, b, c, d, e) {
      return { $: -1, a, b, c, d, e };
    }
  );
  var $elm$core$Dict$balance = F5(
    function(color, key, value, left, right) {
      if (right.$ === -1 && !right.a) {
        var _v1 = right.a;
        var rK = right.b;
        var rV = right.c;
        var rLeft = right.d;
        var rRight = right.e;
        if (left.$ === -1 && !left.a) {
          var _v3 = left.a;
          var lK = left.b;
          var lV = left.c;
          var lLeft = left.d;
          var lRight = left.e;
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            0,
            key,
            value,
            A5($elm$core$Dict$RBNode_elm_builtin, 1, lK, lV, lLeft, lRight),
            A5($elm$core$Dict$RBNode_elm_builtin, 1, rK, rV, rLeft, rRight)
          );
        } else {
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            color,
            rK,
            rV,
            A5($elm$core$Dict$RBNode_elm_builtin, 0, key, value, left, rLeft),
            rRight
          );
        }
      } else {
        if (left.$ === -1 && !left.a && left.d.$ === -1 && !left.d.a) {
          var _v5 = left.a;
          var lK = left.b;
          var lV = left.c;
          var _v6 = left.d;
          var _v7 = _v6.a;
          var llK = _v6.b;
          var llV = _v6.c;
          var llLeft = _v6.d;
          var llRight = _v6.e;
          var lRight = left.e;
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            0,
            lK,
            lV,
            A5($elm$core$Dict$RBNode_elm_builtin, 1, llK, llV, llLeft, llRight),
            A5($elm$core$Dict$RBNode_elm_builtin, 1, key, value, lRight, right)
          );
        } else {
          return A5($elm$core$Dict$RBNode_elm_builtin, color, key, value, left, right);
        }
      }
    }
  );
  var $elm$core$Dict$insertHelp = F3(
    function(key, value, dict) {
      if (dict.$ === -2) {
        return A5($elm$core$Dict$RBNode_elm_builtin, 0, key, value, $elm$core$Dict$RBEmpty_elm_builtin, $elm$core$Dict$RBEmpty_elm_builtin);
      } else {
        var nColor = dict.a;
        var nKey = dict.b;
        var nValue = dict.c;
        var nLeft = dict.d;
        var nRight = dict.e;
        var _v1 = A2($elm$core$Basics$compare, key, nKey);
        switch (_v1) {
          case 0:
            return A5(
              $elm$core$Dict$balance,
              nColor,
              nKey,
              nValue,
              A3($elm$core$Dict$insertHelp, key, value, nLeft),
              nRight
            );
          case 1:
            return A5($elm$core$Dict$RBNode_elm_builtin, nColor, nKey, value, nLeft, nRight);
          default:
            return A5(
              $elm$core$Dict$balance,
              nColor,
              nKey,
              nValue,
              nLeft,
              A3($elm$core$Dict$insertHelp, key, value, nRight)
            );
        }
      }
    }
  );
  var $elm$core$Dict$insert = F3(
    function(key, value, dict) {
      var _v0 = A3($elm$core$Dict$insertHelp, key, value, dict);
      if (_v0.$ === -1 && !_v0.a) {
        var _v1 = _v0.a;
        var k = _v0.b;
        var v = _v0.c;
        var l = _v0.d;
        var r = _v0.e;
        return A5($elm$core$Dict$RBNode_elm_builtin, 1, k, v, l, r);
      } else {
        var x = _v0;
        return x;
      }
    }
  );
  var $elm$core$Dict$getMin = function(dict) {
    getMin:
      while (true) {
        if (dict.$ === -1 && dict.d.$ === -1) {
          var left = dict.d;
          var $temp$dict = left;
          dict = $temp$dict;
          continue getMin;
        } else {
          return dict;
        }
      }
  };
  var $elm$core$Dict$moveRedLeft = function(dict) {
    if (dict.$ === -1 && dict.d.$ === -1 && dict.e.$ === -1) {
      if (dict.e.d.$ === -1 && !dict.e.d.a) {
        var clr = dict.a;
        var k = dict.b;
        var v = dict.c;
        var _v1 = dict.d;
        var lClr = _v1.a;
        var lK = _v1.b;
        var lV = _v1.c;
        var lLeft = _v1.d;
        var lRight = _v1.e;
        var _v2 = dict.e;
        var rClr = _v2.a;
        var rK = _v2.b;
        var rV = _v2.c;
        var rLeft = _v2.d;
        var _v3 = rLeft.a;
        var rlK = rLeft.b;
        var rlV = rLeft.c;
        var rlL = rLeft.d;
        var rlR = rLeft.e;
        var rRight = _v2.e;
        return A5(
          $elm$core$Dict$RBNode_elm_builtin,
          0,
          rlK,
          rlV,
          A5(
            $elm$core$Dict$RBNode_elm_builtin,
            1,
            k,
            v,
            A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
            rlL
          ),
          A5($elm$core$Dict$RBNode_elm_builtin, 1, rK, rV, rlR, rRight)
        );
      } else {
        var clr = dict.a;
        var k = dict.b;
        var v = dict.c;
        var _v4 = dict.d;
        var lClr = _v4.a;
        var lK = _v4.b;
        var lV = _v4.c;
        var lLeft = _v4.d;
        var lRight = _v4.e;
        var _v5 = dict.e;
        var rClr = _v5.a;
        var rK = _v5.b;
        var rV = _v5.c;
        var rLeft = _v5.d;
        var rRight = _v5.e;
        if (clr === 1) {
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            1,
            k,
            v,
            A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
            A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight)
          );
        } else {
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            1,
            k,
            v,
            A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
            A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight)
          );
        }
      }
    } else {
      return dict;
    }
  };
  var $elm$core$Dict$moveRedRight = function(dict) {
    if (dict.$ === -1 && dict.d.$ === -1 && dict.e.$ === -1) {
      if (dict.d.d.$ === -1 && !dict.d.d.a) {
        var clr = dict.a;
        var k = dict.b;
        var v = dict.c;
        var _v1 = dict.d;
        var lClr = _v1.a;
        var lK = _v1.b;
        var lV = _v1.c;
        var _v2 = _v1.d;
        var _v3 = _v2.a;
        var llK = _v2.b;
        var llV = _v2.c;
        var llLeft = _v2.d;
        var llRight = _v2.e;
        var lRight = _v1.e;
        var _v4 = dict.e;
        var rClr = _v4.a;
        var rK = _v4.b;
        var rV = _v4.c;
        var rLeft = _v4.d;
        var rRight = _v4.e;
        return A5(
          $elm$core$Dict$RBNode_elm_builtin,
          0,
          lK,
          lV,
          A5($elm$core$Dict$RBNode_elm_builtin, 1, llK, llV, llLeft, llRight),
          A5(
            $elm$core$Dict$RBNode_elm_builtin,
            1,
            k,
            v,
            lRight,
            A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight)
          )
        );
      } else {
        var clr = dict.a;
        var k = dict.b;
        var v = dict.c;
        var _v5 = dict.d;
        var lClr = _v5.a;
        var lK = _v5.b;
        var lV = _v5.c;
        var lLeft = _v5.d;
        var lRight = _v5.e;
        var _v6 = dict.e;
        var rClr = _v6.a;
        var rK = _v6.b;
        var rV = _v6.c;
        var rLeft = _v6.d;
        var rRight = _v6.e;
        if (clr === 1) {
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            1,
            k,
            v,
            A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
            A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight)
          );
        } else {
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            1,
            k,
            v,
            A5($elm$core$Dict$RBNode_elm_builtin, 0, lK, lV, lLeft, lRight),
            A5($elm$core$Dict$RBNode_elm_builtin, 0, rK, rV, rLeft, rRight)
          );
        }
      }
    } else {
      return dict;
    }
  };
  var $elm$core$Dict$removeHelpPrepEQGT = F7(
    function(targetKey, dict, color, key, value, left, right) {
      if (left.$ === -1 && !left.a) {
        var _v1 = left.a;
        var lK = left.b;
        var lV = left.c;
        var lLeft = left.d;
        var lRight = left.e;
        return A5(
          $elm$core$Dict$RBNode_elm_builtin,
          color,
          lK,
          lV,
          lLeft,
          A5($elm$core$Dict$RBNode_elm_builtin, 0, key, value, lRight, right)
        );
      } else {
        _v2$2:
          while (true) {
            if (right.$ === -1 && right.a === 1) {
              if (right.d.$ === -1) {
                if (right.d.a === 1) {
                  var _v3 = right.a;
                  var _v4 = right.d;
                  var _v5 = _v4.a;
                  return $elm$core$Dict$moveRedRight(dict);
                } else {
                  break _v2$2;
                }
              } else {
                var _v6 = right.a;
                var _v7 = right.d;
                return $elm$core$Dict$moveRedRight(dict);
              }
            } else {
              break _v2$2;
            }
          }
        return dict;
      }
    }
  );
  var $elm$core$Dict$removeMin = function(dict) {
    if (dict.$ === -1 && dict.d.$ === -1) {
      var color = dict.a;
      var key = dict.b;
      var value = dict.c;
      var left = dict.d;
      var lColor = left.a;
      var lLeft = left.d;
      var right = dict.e;
      if (lColor === 1) {
        if (lLeft.$ === -1 && !lLeft.a) {
          var _v3 = lLeft.a;
          return A5(
            $elm$core$Dict$RBNode_elm_builtin,
            color,
            key,
            value,
            $elm$core$Dict$removeMin(left),
            right
          );
        } else {
          var _v4 = $elm$core$Dict$moveRedLeft(dict);
          if (_v4.$ === -1) {
            var nColor = _v4.a;
            var nKey = _v4.b;
            var nValue = _v4.c;
            var nLeft = _v4.d;
            var nRight = _v4.e;
            return A5(
              $elm$core$Dict$balance,
              nColor,
              nKey,
              nValue,
              $elm$core$Dict$removeMin(nLeft),
              nRight
            );
          } else {
            return $elm$core$Dict$RBEmpty_elm_builtin;
          }
        }
      } else {
        return A5(
          $elm$core$Dict$RBNode_elm_builtin,
          color,
          key,
          value,
          $elm$core$Dict$removeMin(left),
          right
        );
      }
    } else {
      return $elm$core$Dict$RBEmpty_elm_builtin;
    }
  };
  var $elm$core$Dict$removeHelp = F2(
    function(targetKey, dict) {
      if (dict.$ === -2) {
        return $elm$core$Dict$RBEmpty_elm_builtin;
      } else {
        var color = dict.a;
        var key = dict.b;
        var value = dict.c;
        var left = dict.d;
        var right = dict.e;
        if (_Utils_cmp(targetKey, key) < 0) {
          if (left.$ === -1 && left.a === 1) {
            var _v4 = left.a;
            var lLeft = left.d;
            if (lLeft.$ === -1 && !lLeft.a) {
              var _v6 = lLeft.a;
              return A5(
                $elm$core$Dict$RBNode_elm_builtin,
                color,
                key,
                value,
                A2($elm$core$Dict$removeHelp, targetKey, left),
                right
              );
            } else {
              var _v7 = $elm$core$Dict$moveRedLeft(dict);
              if (_v7.$ === -1) {
                var nColor = _v7.a;
                var nKey = _v7.b;
                var nValue = _v7.c;
                var nLeft = _v7.d;
                var nRight = _v7.e;
                return A5(
                  $elm$core$Dict$balance,
                  nColor,
                  nKey,
                  nValue,
                  A2($elm$core$Dict$removeHelp, targetKey, nLeft),
                  nRight
                );
              } else {
                return $elm$core$Dict$RBEmpty_elm_builtin;
              }
            }
          } else {
            return A5(
              $elm$core$Dict$RBNode_elm_builtin,
              color,
              key,
              value,
              A2($elm$core$Dict$removeHelp, targetKey, left),
              right
            );
          }
        } else {
          return A2(
            $elm$core$Dict$removeHelpEQGT,
            targetKey,
            A7($elm$core$Dict$removeHelpPrepEQGT, targetKey, dict, color, key, value, left, right)
          );
        }
      }
    }
  );
  var $elm$core$Dict$removeHelpEQGT = F2(
    function(targetKey, dict) {
      if (dict.$ === -1) {
        var color = dict.a;
        var key = dict.b;
        var value = dict.c;
        var left = dict.d;
        var right = dict.e;
        if (_Utils_eq(targetKey, key)) {
          var _v1 = $elm$core$Dict$getMin(right);
          if (_v1.$ === -1) {
            var minKey = _v1.b;
            var minValue = _v1.c;
            return A5(
              $elm$core$Dict$balance,
              color,
              minKey,
              minValue,
              left,
              $elm$core$Dict$removeMin(right)
            );
          } else {
            return $elm$core$Dict$RBEmpty_elm_builtin;
          }
        } else {
          return A5(
            $elm$core$Dict$balance,
            color,
            key,
            value,
            left,
            A2($elm$core$Dict$removeHelp, targetKey, right)
          );
        }
      } else {
        return $elm$core$Dict$RBEmpty_elm_builtin;
      }
    }
  );
  var $elm$core$Dict$remove = F2(
    function(key, dict) {
      var _v0 = A2($elm$core$Dict$removeHelp, key, dict);
      if (_v0.$ === -1 && !_v0.a) {
        var _v1 = _v0.a;
        var k = _v0.b;
        var v = _v0.c;
        var l = _v0.d;
        var r = _v0.e;
        return A5($elm$core$Dict$RBNode_elm_builtin, 1, k, v, l, r);
      } else {
        var x = _v0;
        return x;
      }
    }
  );
  var $elm$core$Dict$update = F3(
    function(targetKey, alter, dictionary) {
      var _v0 = alter(
        A2($elm$core$Dict$get, targetKey, dictionary)
      );
      if (!_v0.$) {
        var value = _v0.a;
        return A3($elm$core$Dict$insert, targetKey, value, dictionary);
      } else {
        return A2($elm$core$Dict$remove, targetKey, dictionary);
      }
    }
  );
  var $elm$http$Http$expectStringResponse = F2(
    function(toMsg, toResult) {
      return A3(
        _Http_expect,
        "",
        $elm$core$Basics$identity,
        A2($elm$core$Basics$composeR, toResult, toMsg)
      );
    }
  );
  var $elm$json$Json$Decode$decodeString = _Json_runOnString;
  var $elm$core$Result$mapError = F2(
    function(f, result) {
      if (!result.$) {
        var v = result.a;
        return $elm$core$Result$Ok(v);
      } else {
        var e = result.a;
        return $elm$core$Result$Err(
          f(e)
        );
      }
    }
  );
  var $jzxhuang$http_extras$Http$Detailed$BadBody = F3(
    function(a, b, c) {
      return { $: 4, a, b, c };
    }
  );
  var $jzxhuang$http_extras$Http$Detailed$BadStatus = F2(
    function(a, b) {
      return { $: 3, a, b };
    }
  );
  var $jzxhuang$http_extras$Http$Detailed$BadUrl = function(a) {
    return { $: 0, a };
  };
  var $jzxhuang$http_extras$Http$Detailed$NetworkError = { $: 2 };
  var $jzxhuang$http_extras$Http$Detailed$Timeout = { $: 1 };
  var $jzxhuang$http_extras$Http$Detailed$resolve = F2(
    function(toResult, response) {
      switch (response.$) {
        case 0:
          var url = response.a;
          return $elm$core$Result$Err(
            $jzxhuang$http_extras$Http$Detailed$BadUrl(url)
          );
        case 1:
          return $elm$core$Result$Err($jzxhuang$http_extras$Http$Detailed$Timeout);
        case 2:
          return $elm$core$Result$Err($jzxhuang$http_extras$Http$Detailed$NetworkError);
        case 3:
          var metadata = response.a;
          var body = response.b;
          return $elm$core$Result$Err(
            A2($jzxhuang$http_extras$Http$Detailed$BadStatus, metadata, body)
          );
        default:
          var metadata = response.a;
          var body = response.b;
          return A2(
            $elm$core$Result$mapError,
            A2($jzxhuang$http_extras$Http$Detailed$BadBody, metadata, body),
            toResult(
              _Utils_Tuple2(metadata, body)
            )
          );
      }
    }
  );
  var $jzxhuang$http_extras$Http$Detailed$responseToJson = F2(
    function(decoder, responseString) {
      return A2(
        $jzxhuang$http_extras$Http$Detailed$resolve,
        function(_v0) {
          var metadata = _v0.a;
          var body = _v0.b;
          return A2(
            $elm$core$Result$mapError,
            $elm$json$Json$Decode$errorToString,
            A2(
              $elm$json$Json$Decode$decodeString,
              A2(
                $elm$json$Json$Decode$map,
                function(res) {
                  return _Utils_Tuple2(metadata, res);
                },
                decoder
              ),
              body
            )
          );
        },
        responseString
      );
    }
  );
  var $jzxhuang$http_extras$Http$Detailed$expectJson = F2(
    function(toMsg, decoder) {
      return A2(
        $elm$http$Http$expectStringResponse,
        toMsg,
        $jzxhuang$http_extras$Http$Detailed$responseToJson(decoder)
      );
    }
  );
  var $elm$http$Http$emptyBody = _Http_emptyBody;
  var $elm$http$Http$Header = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $elm$http$Http$header = $elm$http$Http$Header;
  var $elm$http$Http$Request = function(a) {
    return { $: 1, a };
  };
  var $elm$http$Http$State = F2(
    function(reqs, subs) {
      return { e2: reqs, fi: subs };
    }
  );
  var $elm$http$Http$init = $elm$core$Task$succeed(
    A2($elm$http$Http$State, $elm$core$Dict$empty, _List_Nil)
  );
  var $elm$core$Process$kill = _Scheduler_kill;
  var $elm$core$Process$spawn = _Scheduler_spawn;
  var $elm$http$Http$updateReqs = F3(
    function(router, cmds, reqs) {
      updateReqs:
        while (true) {
          if (!cmds.b) {
            return $elm$core$Task$succeed(reqs);
          } else {
            var cmd = cmds.a;
            var otherCmds = cmds.b;
            if (!cmd.$) {
              var tracker = cmd.a;
              var _v2 = A2($elm$core$Dict$get, tracker, reqs);
              if (_v2.$ === 1) {
                var $temp$router = router, $temp$cmds = otherCmds, $temp$reqs = reqs;
                router = $temp$router;
                cmds = $temp$cmds;
                reqs = $temp$reqs;
                continue updateReqs;
              } else {
                var pid = _v2.a;
                return A2(
                  $elm$core$Task$andThen,
                  function(_v3) {
                    return A3(
                      $elm$http$Http$updateReqs,
                      router,
                      otherCmds,
                      A2($elm$core$Dict$remove, tracker, reqs)
                    );
                  },
                  $elm$core$Process$kill(pid)
                );
              }
            } else {
              var req = cmd.a;
              return A2(
                $elm$core$Task$andThen,
                function(pid2) {
                  var _v4 = req.g4;
                  if (_v4.$ === 1) {
                    return A3($elm$http$Http$updateReqs, router, otherCmds, reqs);
                  } else {
                    var tracker2 = _v4.a;
                    return A3(
                      $elm$http$Http$updateReqs,
                      router,
                      otherCmds,
                      A3($elm$core$Dict$insert, tracker2, pid2, reqs)
                    );
                  }
                },
                $elm$core$Process$spawn(
                  A3(
                    _Http_toTask,
                    router,
                    $elm$core$Platform$sendToApp(router),
                    req
                  )
                )
              );
            }
          }
        }
    }
  );
  var $elm$http$Http$onEffects = F4(
    function(router, cmds, subs, state) {
      return A2(
        $elm$core$Task$andThen,
        function(reqs) {
          return $elm$core$Task$succeed(
            A2($elm$http$Http$State, reqs, subs)
          );
        },
        A3($elm$http$Http$updateReqs, router, cmds, state.e2)
      );
    }
  );
  var $elm$core$List$maybeCons = F3(
    function(f, mx, xs) {
      var _v0 = f(mx);
      if (!_v0.$) {
        var x = _v0.a;
        return A2($elm$core$List$cons, x, xs);
      } else {
        return xs;
      }
    }
  );
  var $elm$core$List$filterMap = F2(
    function(f, xs) {
      return A3(
        $elm$core$List$foldr,
        $elm$core$List$maybeCons(f),
        _List_Nil,
        xs
      );
    }
  );
  var $elm$http$Http$maybeSend = F4(
    function(router, desiredTracker, progress, _v0) {
      var actualTracker = _v0.a;
      var toMsg = _v0.b;
      return _Utils_eq(desiredTracker, actualTracker) ? $elm$core$Maybe$Just(
        A2(
          $elm$core$Platform$sendToApp,
          router,
          toMsg(progress)
        )
      ) : $elm$core$Maybe$Nothing;
    }
  );
  var $elm$http$Http$onSelfMsg = F3(
    function(router, _v0, state) {
      var tracker = _v0.a;
      var progress = _v0.b;
      return A2(
        $elm$core$Task$andThen,
        function(_v1) {
          return $elm$core$Task$succeed(state);
        },
        $elm$core$Task$sequence(
          A2(
            $elm$core$List$filterMap,
            A3($elm$http$Http$maybeSend, router, tracker, progress),
            state.fi
          )
        )
      );
    }
  );
  var $elm$http$Http$Cancel = function(a) {
    return { $: 0, a };
  };
  var $elm$http$Http$cmdMap = F2(
    function(func, cmd) {
      if (!cmd.$) {
        var tracker = cmd.a;
        return $elm$http$Http$Cancel(tracker);
      } else {
        var r = cmd.a;
        return $elm$http$Http$Request(
          {
            fB: r.fB,
            d0: r.d0,
            fV: A2(_Http_mapExpect, func, r.fV),
            es: r.es,
            eJ: r.eJ,
            fo: r.fo,
            g4: r.g4,
            ft: r.ft
          }
        );
      }
    }
  );
  var $elm$http$Http$MySub = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $elm$http$Http$subMap = F2(
    function(func, _v0) {
      var tracker = _v0.a;
      var toMsg = _v0.b;
      return A2(
        $elm$http$Http$MySub,
        tracker,
        A2($elm$core$Basics$composeR, toMsg, func)
      );
    }
  );
  _Platform_effectManagers["Http"] = _Platform_createManager($elm$http$Http$init, $elm$http$Http$onEffects, $elm$http$Http$onSelfMsg, $elm$http$Http$cmdMap, $elm$http$Http$subMap);
  var $elm$http$Http$command = _Platform_leaf("Http");
  var $elm$http$Http$subscription = _Platform_leaf("Http");
  var $elm$http$Http$request = function(r) {
    return $elm$http$Http$command(
      $elm$http$Http$Request(
        { fB: false, d0: r.d0, fV: r.fV, es: r.es, eJ: r.eJ, fo: r.fo, g4: r.g4, ft: r.ft }
      )
    );
  };
  var $author$project$IIIF$Request$request = F3(
    function(acceptHeaders, expect, url) {
      return $elm$http$Http$request(
        {
          d0: $elm$http$Http$emptyBody,
          fV: expect,
          es: A2(
            $elm$core$List$map,
            $elm$http$Http$header("Accept"),
            acceptHeaders
          ),
          eJ: "GET",
          fo: $elm$core$Maybe$Nothing,
          g4: $elm$core$Maybe$Nothing,
          ft: url
        }
      );
    }
  );
  var $elm$json$Json$Decode$list = _Json_decodeList;
  var $elm$json$Json$Decode$oneOf = _Json_oneOf;
  var $author$project$IIIF$Manifest$iiifV3PresentationContextString = "http://iiif.io/api/presentation/3/context.json";
  var $elm$core$List$any = F2(
    function(isOkay, list) {
      any:
        while (true) {
          if (!list.b) {
            return false;
          } else {
            var x = list.a;
            var xs = list.b;
            if (isOkay(x)) {
              return true;
            } else {
              var $temp$isOkay = isOkay, $temp$list = xs;
              isOkay = $temp$isOkay;
              list = $temp$list;
              continue any;
            }
          }
        }
    }
  );
  var $elm$core$List$member = F2(
    function(x, xs) {
      return A2(
        $elm$core$List$any,
        function(a) {
          return _Utils_eq(a, x);
        },
        xs
      );
    }
  );
  var $elm$json$Json$Decode$string = _Json_decodeString;
  var $author$project$IIIF$Manifest$IIIFCollection = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $author$project$IIIF$Manifest$IIIFManifest = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $author$project$IIIF$Manifest$ResourceCollection = function(a) {
    return { $: 1, a };
  };
  var $author$project$IIIF$Manifest$ResourceManifest = function(a) {
    return { $: 0, a };
  };
  var $elm$core$Basics$composeL = F3(
    function(g, f, x) {
      return g(
        f(x)
      );
    }
  );
  var $elm$json$Json$Decode$fail = _Json_fail;
  var $author$project$IIIF$Manifest$Collection = F4(
    function(id, label, summary, items) {
      return { f2: id, eE: items, f8: label, fj: summary };
    }
  );
  var $author$project$IIIF$Manifest$CollectionItem = function(a) {
    return { $: 0, a };
  };
  var $author$project$IIIF$Manifest$ManifestItem = function(a) {
    return { $: 1, a };
  };
  var $author$project$IIIF$Utilities$applyDecoder = F2(
    function(valueDecoder, pipeline) {
      return A3(
        $elm$json$Json$Decode$map2,
        F2(
          function(value, fn) {
            return fn(value);
          }
        ),
        valueDecoder,
        pipeline
      );
    }
  );
  var $author$project$IIIF$Utilities$custom = F2(
    function(decoder, pipeline) {
      return A2($author$project$IIIF$Utilities$applyDecoder, decoder, pipeline);
    }
  );
  var $elm$json$Json$Decode$lazy = function(thunk) {
    return A2(
      $elm$json$Json$Decode$andThen,
      thunk,
      $elm$json$Json$Decode$succeed(0)
    );
  };
  var $elm$json$Json$Decode$maybe = function(decoder) {
    return $elm$json$Json$Decode$oneOf(
      _List_fromArray(
        [
          A2($elm$json$Json$Decode$map, $elm$core$Maybe$Just, decoder),
          $elm$json$Json$Decode$succeed($elm$core$Maybe$Nothing)
        ]
      )
    );
  };
  var $author$project$IIIF$Utilities$optional = F4(
    function(field, decoder, fallback, pipeline) {
      var fieldDecoder = $elm$json$Json$Decode$oneOf(
        _List_fromArray(
          [
            A2($elm$json$Json$Decode$field, field, decoder),
            $elm$json$Json$Decode$succeed(fallback)
          ]
        )
      );
      return A2($author$project$IIIF$Utilities$applyDecoder, fieldDecoder, pipeline);
    }
  );
  var $author$project$IIIF$Utilities$required = F3(
    function(field, decoder, pipeline) {
      return A2(
        $author$project$IIIF$Utilities$applyDecoder,
        A2($elm$json$Json$Decode$field, field, decoder),
        pipeline
      );
    }
  );
  var $author$project$IIIF$Manifest$LayoutV2 = function(a) {
    return { $: 0, a };
  };
  var $author$project$IIIF$Manifest$Manifest = function(id) {
    return function(label) {
      return function(metadata) {
        return function(viewingDirection) {
          return function(summary) {
            return function(viewingLayout) {
              return function(canvases) {
                return function(ranges) {
                  return function(homepage) {
                    return function(logo) {
                      return function(provider) {
                        return function(thumbnail) {
                          return function(requiredStatement) {
                            return { d5: canvases, cd: homepage, f2: id, f8: label, ci: logo, ds: metadata, eZ: provider, e$: ranges, e4: requiredStatement, fj: summary, g1: thumbnail, fu: viewingDirection, fv: viewingLayout };
                          };
                        };
                      };
                    };
                  };
                };
              };
            };
          };
        };
      };
    };
  };
  var $author$project$IIIF$Utilities$hardcoded = F2(
    function(value, pipeline) {
      return A2(
        $author$project$IIIF$Utilities$applyDecoder,
        $elm$json$Json$Decode$succeed(value),
        pipeline
      );
    }
  );
  var $elm$core$List$singleton = function(value) {
    return _List_fromArray(
      [value]
    );
  };
  var $author$project$IIIF$Manifest$HomePage = F4(
    function(id, label, format, type_) {
      return { dj: format, f2: id, f8: label, be: type_ };
    }
  );
  var $author$project$IIIF$Manifest$OtherFormat = function(a) {
    return { $: 1, a };
  };
  var $author$project$IIIF$Manifest$OtherResource = function(a) {
    return { $: 1, a };
  };
  var $author$project$IIIF$Language$LanguageValues = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$defaultLabelMap = _List_fromArray(
    [
      A2(
        $author$project$IIIF$Language$LanguageValues,
        8,
        _List_fromArray(
          ["Homepage"]
        )
      )
    ]
  );
  var $author$project$IIIF$Manifest$ImageJpeg = { $: 0 };
  var $author$project$IIIF$Decoders$SharedDecoders$mediaFormatFromString = function(value) {
    if (value === "image/jpeg") {
      return $author$project$IIIF$Manifest$ImageJpeg;
    } else {
      return $author$project$IIIF$Manifest$OtherFormat(value);
    }
  };
  var $author$project$IIIF$Decoders$SharedDecoders$formatDecoder = A2($elm$json$Json$Decode$map, $author$project$IIIF$Decoders$SharedDecoders$mediaFormatFromString, $elm$json$Json$Decode$string);
  var $author$project$IIIF$Manifest$Video = { $: 0 };
  var $author$project$IIIF$Decoders$SharedDecoders$resourceTypeFromString = function(value) {
    if (value === "Video") {
      return $author$project$IIIF$Manifest$Video;
    } else {
      return $author$project$IIIF$Manifest$OtherResource(value);
    }
  };
  var $author$project$IIIF$Decoders$SharedDecoders$resourceTypeDecoder = A2($elm$json$Json$Decode$map, $author$project$IIIF$Decoders$SharedDecoders$resourceTypeFromString, $elm$json$Json$Decode$string);
  var $elm$json$Json$Decode$keyValuePairs = _Json_decodeKeyValuePairs;
  var $elm$core$Dict$fromList = function(assocs) {
    return A3(
      $elm$core$List$foldl,
      F2(
        function(_v0, dict) {
          var key = _v0.a;
          var value = _v0.b;
          return A3($elm$core$Dict$insert, key, value, dict);
        }
      ),
      $elm$core$Dict$empty,
      assocs
    );
  };
  var $author$project$IIIF$Language$languageOptions = _List_fromArray(
    [
      _Utils_Tuple3("en", "English", 0),
      _Utils_Tuple3("de", "Deutsch", 1),
      _Utils_Tuple3("fr", "Fran\xE7ais", 2),
      _Utils_Tuple3("it", "Italiano", 3),
      _Utils_Tuple3("es", "Espa\xF1ol", 4),
      _Utils_Tuple3("pt", "Portugu\xEAs", 5),
      _Utils_Tuple3("pl", "Polskie", 6),
      _Utils_Tuple3("none", "None", 7)
    ]
  );
  var $elm$core$Maybe$withDefault = F2(
    function(_default, maybe) {
      if (!maybe.$) {
        var value = maybe.a;
        return value;
      } else {
        return _default;
      }
    }
  );
  var $author$project$IIIF$Language$parseLocaleToLanguage = function(locale) {
    return A2(
      $elm$core$Maybe$withDefault,
      8,
      A2(
        $elm$core$Dict$get,
        locale,
        $elm$core$Dict$fromList(
          A2(
            $elm$core$List$map,
            function(_v0) {
              var l = _v0.a;
              var s = _v0.c;
              return _Utils_Tuple2(l, s);
            },
            $author$project$IIIF$Language$languageOptions
          )
        )
      )
    );
  };
  var $author$project$IIIF$Language$languageDecoder = function(locale) {
    return $elm$json$Json$Decode$succeed(
      $author$project$IIIF$Language$parseLocaleToLanguage(locale)
    );
  };
  var $author$project$IIIF$Language$languageValuesDecoder = function(_v0) {
    var locale = _v0.a;
    var translations = _v0.b;
    return A2(
      $elm$json$Json$Decode$map,
      function(lang) {
        return A2($author$project$IIIF$Language$LanguageValues, lang, translations);
      },
      $author$project$IIIF$Language$languageDecoder(locale)
    );
  };
  var $author$project$IIIF$Language$languageMapDecoder = function(json) {
    return A3(
      $elm$core$List$foldl,
      F2(
        function(map, maps) {
          return A3(
            $elm$json$Json$Decode$map2,
            $elm$core$List$cons,
            $author$project$IIIF$Language$languageValuesDecoder(map),
            maps
          );
        }
      ),
      $elm$json$Json$Decode$succeed(_List_Nil),
      json
    );
  };
  var $author$project$IIIF$Language$languageMapLabelDecoder = A2(
    $elm$json$Json$Decode$andThen,
    $author$project$IIIF$Language$languageMapDecoder,
    $elm$json$Json$Decode$keyValuePairs(
      $elm$json$Json$Decode$list($elm$json$Json$Decode$string)
    )
  );
  var $author$project$IIIF$Language$mapStringToUnknownDecoder = function(label) {
    return $elm$json$Json$Decode$succeed(
      _List_fromArray(
        [
          A2(
            $author$project$IIIF$Language$LanguageValues,
            8,
            _List_fromArray(
              [label]
            )
          )
        ]
      )
    );
  };
  var $author$project$IIIF$Language$stringToLanguageMapLabelDecoder = A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Language$mapStringToUnknownDecoder, $elm$json$Json$Decode$string);
  var $author$project$IIIF$Language$v2LanguageValueObjectDecoder = A3(
    $elm$json$Json$Decode$map2,
    F2(
      function(value, locale) {
        return _List_fromArray(
          [
            A2(
              $author$project$IIIF$Language$LanguageValues,
              $author$project$IIIF$Language$parseLocaleToLanguage(locale),
              _List_fromArray(
                [value]
              )
            )
          ]
        );
      }
    ),
    A2($elm$json$Json$Decode$field, "@value", $elm$json$Json$Decode$string),
    $elm$json$Json$Decode$oneOf(
      _List_fromArray(
        [
          A2($elm$json$Json$Decode$field, "@language", $elm$json$Json$Decode$string),
          $elm$json$Json$Decode$succeed("none")
        ]
      )
    )
  );
  var $author$project$IIIF$Language$v2LanguageMapLabelDecoder = $elm$json$Json$Decode$oneOf(
    _List_fromArray(
      [$author$project$IIIF$Language$languageMapLabelDecoder, $author$project$IIIF$Language$stringToLanguageMapLabelDecoder, $author$project$IIIF$Language$v2LanguageValueObjectDecoder]
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2HomePageDecoder = A4(
    $author$project$IIIF$Utilities$optional,
    "@type",
    $author$project$IIIF$Decoders$SharedDecoders$resourceTypeDecoder,
    $author$project$IIIF$Manifest$OtherResource("Text"),
    A4(
      $author$project$IIIF$Utilities$optional,
      "format",
      $author$project$IIIF$Decoders$SharedDecoders$formatDecoder,
      $author$project$IIIF$Manifest$OtherFormat("text/html"),
      A4(
        $author$project$IIIF$Utilities$optional,
        "label",
        $author$project$IIIF$Language$v2LanguageMapLabelDecoder,
        $author$project$IIIF$Decoders$V2PresentationDecoders$defaultLabelMap,
        A3(
          $author$project$IIIF$Utilities$required,
          "@id",
          $elm$json$Json$Decode$string,
          $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$HomePage)
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2HomePageListDecoder = $elm$json$Json$Decode$oneOf(
    _List_fromArray(
      [
        $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V2PresentationDecoders$v2HomePageDecoder),
        A2($elm$json$Json$Decode$map, $elm$core$List$singleton, $author$project$IIIF$Decoders$V2PresentationDecoders$v2HomePageDecoder)
      ]
    )
  );
  var $author$project$IIIF$Manifest$IIIFImage = F4(
    function(id, label, imageType, service) {
      return { f2: id, ev: imageType, f8: label, gR: service };
    }
  );
  var $elm$core$Maybe$andThen = F2(
    function(callback, maybeValue) {
      if (!maybeValue.$) {
        var value = maybeValue.a;
        return callback(value);
      } else {
        return $elm$core$Maybe$Nothing;
      }
    }
  );
  var $elm$core$String$endsWith = _String_endsWith;
  var $author$project$IIIF$Image$ImageRequestParameters = F7(
    function(host, prefix, region, size, rotation, quality, format) {
      return { dj: format, ad: host, ap: prefix, dF: quality, cA: region, cD: rotation, cK: size };
    }
  );
  var $author$project$IIIF$Image$ImageUri = function(a) {
    return { $: 1, a };
  };
  var $elm$core$Maybe$map2 = F3(
    function(func, ma, mb) {
      if (ma.$ === 1) {
        return $elm$core$Maybe$Nothing;
      } else {
        var a = ma.a;
        if (mb.$ === 1) {
          return $elm$core$Maybe$Nothing;
        } else {
          var b = mb.a;
          return $elm$core$Maybe$Just(
            A2(func, a, b)
          );
        }
      }
    }
  );
  var $author$project$IIIF$Utilities$applyMaybe = F2(
    function(argParser, funcParser) {
      return A3($elm$core$Maybe$map2, $elm$core$Basics$apL, funcParser, argParser);
    }
  );
  var $author$project$IIIF$Image$formatParser = function(inp) {
    var _v0 = A2($elm$core$String$split, ".", inp);
    if (_v0.b && _v0.b.b && !_v0.b.b.b) {
      var _v1 = _v0.b;
      var format = _v1.a;
      return format === "jpg" ? $elm$core$Maybe$Just(0) : format === "tif" ? $elm$core$Maybe$Just(1) : format === "png" ? $elm$core$Maybe$Just(2) : format === "gif" ? $elm$core$Maybe$Just(4) : format === "jp2" ? $elm$core$Maybe$Just(3) : format === "pdf" ? $elm$core$Maybe$Just(5) : format === "webp" ? $elm$core$Maybe$Just(6) : $elm$core$Maybe$Nothing;
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$IIIF$Image$FullRegion = { $: 0 };
  var $author$project$IIIF$Image$SquareRegion = { $: 1 };
  var $author$project$IIIF$Image$fullSquareRegionParser = function(inp) {
    return inp === "full" ? $elm$core$Maybe$Just($author$project$IIIF$Image$FullRegion) : inp === "square" ? $elm$core$Maybe$Just($author$project$IIIF$Image$SquareRegion) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Utilities$oneOfMaybes = F2(
    function(fmbs, a) {
      oneOfMaybes:
        while (true) {
          if (!fmbs.b) {
            return $elm$core$Maybe$Nothing;
          } else {
            var fmb = fmbs.a;
            var rest = fmbs.b;
            var _v1 = fmb(a);
            if (!_v1.$) {
              var b = _v1.a;
              return $elm$core$Maybe$Just(b);
            } else {
              var $temp$fmbs = rest, $temp$a = a;
              fmbs = $temp$fmbs;
              a = $temp$a;
              continue oneOfMaybes;
            }
          }
        }
    }
  );
  var $author$project$IIIF$Image$PctSizeRegion = function(a) {
    return { $: 3, a };
  };
  var $elm$core$String$toFloat = _String_toFloat;
  var $author$project$IIIF$Image$pctSizeRegionParser = function(inp) {
    var transformedInput = A2(
      $elm$core$List$filterMap,
      $elm$core$String$toFloat,
      A2(
        $elm$core$String$split,
        ",",
        A2($elm$core$String$dropLeft, 4, inp)
      )
    );
    if (transformedInput.b && transformedInput.b.b && transformedInput.b.b.b && transformedInput.b.b.b.b && !transformedInput.b.b.b.b.b) {
      var x = transformedInput.a;
      var _v1 = transformedInput.b;
      var y = _v1.a;
      var _v2 = _v1.b;
      var w = _v2.a;
      var _v3 = _v2.b;
      var h = _v3.a;
      return $elm$core$Maybe$Just(
        $author$project$IIIF$Image$PctSizeRegion(
          { cb: h, cV: w, cX: x, cY: y }
        )
      );
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$IIIF$Image$SizeRegion = function(a) {
    return { $: 2, a };
  };
  var $author$project$IIIF$Image$sizeRegionParser = function(inp) {
    var transformedInput = A2(
      $elm$core$List$filterMap,
      $elm$core$String$toInt,
      A2($elm$core$String$split, ",", inp)
    );
    if (transformedInput.b && transformedInput.b.b && transformedInput.b.b.b && transformedInput.b.b.b.b && !transformedInput.b.b.b.b.b) {
      var x = transformedInput.a;
      var _v1 = transformedInput.b;
      var y = _v1.a;
      var _v2 = _v1.b;
      var w = _v2.a;
      var _v3 = _v2.b;
      var h = _v3.a;
      return $elm$core$Maybe$Just(
        $author$project$IIIF$Image$SizeRegion(
          { cb: h, cV: w, cX: x, cY: y }
        )
      );
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$IIIF$Image$imageRegionParser = function(inp) {
    return A2(
      $author$project$IIIF$Utilities$oneOfMaybes,
      _List_fromArray(
        [$author$project$IIIF$Image$fullSquareRegionParser, $author$project$IIIF$Image$sizeRegionParser, $author$project$IIIF$Image$pctSizeRegionParser]
      ),
      inp
    );
  };
  var $author$project$IIIF$Image$ExactHeightOnlySize = function(a) {
    return { $: 5, a };
  };
  var $elm$core$Maybe$map = F2(
    function(f, maybe) {
      if (!maybe.$) {
        var value = maybe.a;
        return $elm$core$Maybe$Just(
          f(value)
        );
      } else {
        return $elm$core$Maybe$Nothing;
      }
    }
  );
  var $author$project$IIIF$Image$exactHeightOnlySizeParser = function(inp) {
    return A2($elm$core$String$startsWith, "^,", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$ExactHeightOnlySize,
      $elm$core$String$toInt(
        A2($elm$core$String$dropLeft, 2, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$ExactPercentSize = function(a) {
    return { $: 7, a };
  };
  var $author$project$IIIF$Image$exactPercentSizeParser = function(inp) {
    return A2($elm$core$String$startsWith, "^pct:", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$ExactPercentSize,
      $elm$core$String$toFloat(
        A2($elm$core$String$dropLeft, 5, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$ExactScaledWidthAndHeightSize = function(a) {
    return { $: 11, a };
  };
  var $elm$core$Tuple$pair = F2(
    function(a, b) {
      return _Utils_Tuple2(a, b);
    }
  );
  var $author$project$IIIF$Image$whSizeParser = function(inp) {
    var _v0 = A2($elm$core$String$split, ",", inp);
    if (_v0.b && _v0.b.b && !_v0.b.b.b) {
      var width = _v0.a;
      var _v1 = _v0.b;
      var height = _v1.a;
      return A3(
        $elm$core$Maybe$map2,
        $elm$core$Tuple$pair,
        $elm$core$String$toInt(width),
        $elm$core$String$toInt(height)
      );
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$IIIF$Image$exactScaledWidthAndHeightSizeParser = function(inp) {
    return A2($elm$core$String$startsWith, "^!", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$ExactScaledWidthAndHeightSize,
      $author$project$IIIF$Image$whSizeParser(
        A2($elm$core$String$dropLeft, 2, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$ExactWidthAndHeightSize = function(a) {
    return { $: 9, a };
  };
  var $author$project$IIIF$Image$exactWidthAndHeightSizeParser = function(inp) {
    return A2($elm$core$String$startsWith, "^", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$ExactWidthAndHeightSize,
      $author$project$IIIF$Image$whSizeParser(
        A2($elm$core$String$dropLeft, 1, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$ExactWidthOnlySize = function(a) {
    return { $: 3, a };
  };
  var $elm$core$Basics$negate = function(n) {
    return -n;
  };
  var $elm$core$String$dropRight = F2(
    function(n, string) {
      return n < 1 ? string : A3($elm$core$String$slice, 0, -n, string);
    }
  );
  var $author$project$IIIF$Image$exactWidthOnlySizeParser = function(inp) {
    return A2($elm$core$String$endsWith, ",", inp) && A2($elm$core$String$startsWith, "^", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$ExactWidthOnlySize,
      $elm$core$String$toInt(
        A2(
          $elm$core$String$dropLeft,
          1,
          A2($elm$core$String$dropRight, 1, inp)
        )
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$HeightOnlySize = function(a) {
    return { $: 4, a };
  };
  var $author$project$IIIF$Image$heightOnlySizeParser = function(inp) {
    return A2($elm$core$String$startsWith, ",", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$HeightOnlySize,
      $elm$core$String$toInt(
        A2($elm$core$String$dropLeft, 1, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$ExactMaxSize = { $: 1 };
  var $author$project$IIIF$Image$MaxSize = { $: 0 };
  var $author$project$IIIF$Image$maxSizeParser = function(inp) {
    return inp === "max" || inp === "full" ? $elm$core$Maybe$Just($author$project$IIIF$Image$MaxSize) : inp === "^max" ? $elm$core$Maybe$Just($author$project$IIIF$Image$ExactMaxSize) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$PercentSize = function(a) {
    return { $: 6, a };
  };
  var $author$project$IIIF$Image$percentSizeParser = function(inp) {
    return A2($elm$core$String$startsWith, "pct:", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$PercentSize,
      $elm$core$String$toFloat(
        A2($elm$core$String$dropLeft, 4, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$ScaledWidthAndHeightSize = function(a) {
    return { $: 10, a };
  };
  var $author$project$IIIF$Image$scaledWidthAndHeightSizeParser = function(inp) {
    return A2($elm$core$String$startsWith, "!", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$ScaledWidthAndHeightSize,
      $author$project$IIIF$Image$whSizeParser(
        A2($elm$core$String$dropLeft, 1, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$WidthAndHeightSize = function(a) {
    return { $: 8, a };
  };
  var $author$project$IIIF$Image$widthAndHeightSizeParser = function(inp) {
    var _v0 = A2($elm$core$String$split, ",", inp);
    if (_v0.b && _v0.b.b && !_v0.b.b.b) {
      var _v1 = _v0.b;
      return A2(
        $elm$core$Maybe$map,
        $author$project$IIIF$Image$WidthAndHeightSize,
        $author$project$IIIF$Image$whSizeParser(inp)
      );
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$IIIF$Image$WidthOnlySize = function(a) {
    return { $: 2, a };
  };
  var $author$project$IIIF$Image$widthOnlySizeParser = function(inp) {
    return A2($elm$core$String$endsWith, ",", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$WidthOnlySize,
      $elm$core$String$toInt(
        A2($elm$core$String$dropRight, 1, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$imageSizeParser = function(inp) {
    return A2(
      $author$project$IIIF$Utilities$oneOfMaybes,
      _List_fromArray(
        [$author$project$IIIF$Image$maxSizeParser, $author$project$IIIF$Image$widthOnlySizeParser, $author$project$IIIF$Image$exactWidthOnlySizeParser, $author$project$IIIF$Image$heightOnlySizeParser, $author$project$IIIF$Image$exactHeightOnlySizeParser, $author$project$IIIF$Image$percentSizeParser, $author$project$IIIF$Image$exactPercentSizeParser, $author$project$IIIF$Image$widthAndHeightSizeParser, $author$project$IIIF$Image$exactWidthAndHeightSizeParser, $author$project$IIIF$Image$scaledWidthAndHeightSizeParser, $author$project$IIIF$Image$exactScaledWidthAndHeightSizeParser]
      ),
      inp
    );
  };
  var $author$project$IIIF$Image$qualityParser = function(inp) {
    var _v0 = A2($elm$core$String$split, ".", inp);
    if (_v0.b && _v0.b.b && !_v0.b.b.b) {
      var quality = _v0.a;
      var _v1 = _v0.b;
      return quality === "default" ? $elm$core$Maybe$Just(3) : quality === "native" ? $elm$core$Maybe$Just(4) : quality === "color" ? $elm$core$Maybe$Just(0) : quality === "gray" ? $elm$core$Maybe$Just(1) : quality === "bitonal" ? $elm$core$Maybe$Just(2) : $elm$core$Maybe$Nothing;
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$IIIF$Image$MirroredRotation = function(a) {
    return { $: 1, a };
  };
  var $author$project$IIIF$Image$mirroredRotationParser = function(inp) {
    return A2($elm$core$String$startsWith, "!", inp) ? A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$MirroredRotation,
      $elm$core$String$toFloat(
        A2($elm$core$String$dropLeft, 1, inp)
      )
    ) : $elm$core$Maybe$Nothing;
  };
  var $author$project$IIIF$Image$NormalRotation = function(a) {
    return { $: 0, a };
  };
  var $author$project$IIIF$Image$normalRotationParser = function(inp) {
    return A2(
      $elm$core$Maybe$map,
      $author$project$IIIF$Image$NormalRotation,
      $elm$core$String$toFloat(inp)
    );
  };
  var $author$project$IIIF$Image$rotationParser = function(inp) {
    return A2(
      $author$project$IIIF$Utilities$oneOfMaybes,
      _List_fromArray(
        [$author$project$IIIF$Image$normalRotationParser, $author$project$IIIF$Image$mirroredRotationParser]
      ),
      inp
    );
  };
  var $author$project$IIIF$Image$imageUriParser = F2(
    function(host, pathComponents) {
      var _v0 = $elm$core$List$reverse(pathComponents);
      if (_v0.b && _v0.b.b && _v0.b.b.b && _v0.b.b.b.b) {
        var qualityFormat = _v0.a;
        var _v1 = _v0.b;
        var rotation = _v1.a;
        var _v2 = _v1.b;
        var size = _v2.a;
        var _v3 = _v2.b;
        var region = _v3.a;
        var ident = _v3.b;
        var imageIdent = A2(
          $elm$core$String$join,
          "/",
          $elm$core$List$reverse(ident)
        );
        return A2(
          $elm$core$Maybe$map,
          $author$project$IIIF$Image$ImageUri,
          A2(
            $author$project$IIIF$Utilities$applyMaybe,
            $author$project$IIIF$Image$formatParser(qualityFormat),
            A2(
              $author$project$IIIF$Utilities$applyMaybe,
              $author$project$IIIF$Image$qualityParser(qualityFormat),
              A2(
                $author$project$IIIF$Utilities$applyMaybe,
                $author$project$IIIF$Image$rotationParser(rotation),
                A2(
                  $author$project$IIIF$Utilities$applyMaybe,
                  $author$project$IIIF$Image$imageSizeParser(size),
                  A2(
                    $author$project$IIIF$Utilities$applyMaybe,
                    $author$project$IIIF$Image$imageRegionParser(region),
                    $elm$core$Maybe$Just(
                      A2($author$project$IIIF$Image$ImageRequestParameters, host, imageIdent)
                    )
                  )
                )
              )
            )
          )
        );
      } else {
        return $elm$core$Maybe$Nothing;
      }
    }
  );
  var $author$project$IIIF$Image$InfoUri = function(a) {
    return { $: 0, a };
  };
  var $elm$core$List$filter = F2(
    function(isGood, list) {
      return A3(
        $elm$core$List$foldr,
        F2(
          function(x, xs) {
            return isGood(x) ? A2($elm$core$List$cons, x, xs) : xs;
          }
        ),
        _List_Nil,
        list
      );
    }
  );
  var $author$project$IIIF$Utilities$remove = F2(
    function(item, items) {
      return A2(
        $elm$core$List$filter,
        $elm$core$Basics$neq(item),
        items
      );
    }
  );
  var $author$project$IIIF$Image$infoUriParser = F2(
    function(host, pathComponents) {
      var identifier = A2(
        $elm$core$String$join,
        "/",
        A2($author$project$IIIF$Utilities$remove, "info.json", pathComponents)
      );
      return $elm$core$Maybe$Just(
        $author$project$IIIF$Image$InfoUri(
          { ad: host, ap: identifier }
        )
      );
    }
  );
  var $elm$core$List$append = F2(
    function(xs, ys) {
      if (!ys.b) {
        return xs;
      } else {
        return A3($elm$core$List$foldr, $elm$core$List$cons, ys, xs);
      }
    }
  );
  var $elm$core$List$concat = function(lists) {
    return A3($elm$core$List$foldr, $elm$core$List$append, _List_Nil, lists);
  };
  var $elm$core$List$concatMap = F2(
    function(f, list) {
      return $elm$core$List$concat(
        A2($elm$core$List$map, f, list)
      );
    }
  );
  var $author$project$IIIF$Utilities$cartesianProduct = function(lists) {
    return A3(
      $elm$core$List$foldr,
      F2(
        function(current, acc) {
          return A2(
            $elm$core$List$concatMap,
            function(item) {
              return A2(
                $elm$core$List$map,
                $elm$core$List$cons(item),
                acc
              );
            },
            current
          );
        }
      ),
      _List_fromArray(
        [_List_Nil]
      ),
      lists
    );
  };
  var $author$project$IIIF$Image$possibleSuffixes = (function() {
    var qualitySuffixes = _List_fromArray(
      ["color", "gray", "bitonal", "default", "native"]
    );
    var formatSuffixes = _List_fromArray(
      ["jpg", "tif", "png", "gif", "jp2", "pdf", "webp"]
    );
    return A2(
      $elm$core$List$map,
      $elm$core$String$join("."),
      $author$project$IIIF$Utilities$cartesianProduct(
        _List_fromArray(
          [qualitySuffixes, formatSuffixes]
        )
      )
    );
  })();
  var $author$project$IIIF$Image$parseIiifImageUrl = function(_v0) {
    var protocol = _v0.gB;
    var host = _v0.ad;
    var port_ = _v0.gz;
    var path = _v0.gw;
    var query = _v0.gD;
    var fragment = _v0.f$;
    var splitPath = A2($elm$core$String$split, "/", path);
    var protocolStr = (function() {
      if (!protocol) {
        return "http://";
      } else {
        return "https://";
      }
    })();
    var isImageApiUri = A2(
      $elm$core$List$any,
      function(s) {
        return A2($elm$core$String$endsWith, s, path);
      },
      $author$project$IIIF$Image$possibleSuffixes
    );
    var addr = A2(
      $elm$core$Maybe$withDefault,
      _Utils_ap(protocolStr, host),
      A2(
        $elm$core$Maybe$map,
        function(p) {
          return protocolStr + (host + (":" + $elm$core$String$fromInt(p)));
        },
        port_
      )
    );
    return isImageApiUri ? A2($author$project$IIIF$Image$imageUriParser, addr, splitPath) : A2($author$project$IIIF$Image$infoUriParser, addr, splitPath);
  };
  var $author$project$IIIF$Image$parseIiifImageAddress = function(fullAddress) {
    return A2(
      $elm$core$Maybe$andThen,
      $author$project$IIIF$Image$parseIiifImageUrl,
      $elm$url$Url$fromString(fullAddress)
    );
  };
  var $author$project$IIIF$Decoders$SharedDecoders$convertImageIdToImageUri = function(idValue) {
    var _v0 = $author$project$IIIF$Image$parseIiifImageAddress(idValue);
    if (!_v0.$) {
      var url = _v0.a;
      return $elm$json$Json$Decode$succeed(url);
    } else {
      return $elm$json$Json$Decode$fail("Could not decode image Url");
    }
  };
  var $author$project$IIIF$Image$imageUriToInfoUri = function(inp) {
    if (!inp.$) {
      return inp;
    } else {
      var params = inp.a;
      return $author$project$IIIF$Image$InfoUri(
        { ad: params.ad, ap: params.ap }
      );
    }
  };
  var $elm$json$Json$Decode$at = F2(
    function(fields, decoder) {
      return A3($elm$core$List$foldr, $elm$json$Json$Decode$field, decoder, fields);
    }
  );
  var $author$project$IIIF$Utilities$requiredAt = F3(
    function(path, decoder, pipeline) {
      return A2(
        $author$project$IIIF$Utilities$applyDecoder,
        A2($elm$json$Json$Decode$at, path, decoder),
        pipeline
      );
    }
  );
  var $author$project$IIIF$Decoders$SharedDecoders$serviceTypeStringToService = function(val) {
    switch (val) {
      case "AuthLogoutService1":
        return 6;
      case "AuthTokenService1":
        return 5;
      case "AutoCompleteService1":
        return 4;
      case "ImageService1":
        return 0;
      case "ImageService2":
        return 1;
      case "ImageService3":
        return 2;
      case "SearchService1":
        return 3;
      case "http://iiif.io/api/image/2/context.json":
        return 1;
      case "http://iiif.io/api/image/3/context.json":
        return 2;
      default:
        return 7;
    }
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2ServiceTypeDecoder = function(stype) {
    return $elm$json$Json$Decode$succeed(
      $elm$core$List$singleton(
        $author$project$IIIF$Decoders$SharedDecoders$serviceTypeStringToService(stype)
      )
    );
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoder = A3(
    $author$project$IIIF$Utilities$requiredAt,
    _List_fromArray(
      ["service", "@context"]
    ),
    A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$V2PresentationDecoders$v2ServiceTypeDecoder, $elm$json$Json$Decode$string),
    A2(
      $author$project$IIIF$Utilities$hardcoded,
      0,
      A4(
        $author$project$IIIF$Utilities$optional,
        "label",
        $elm$json$Json$Decode$maybe($author$project$IIIF$Language$v2LanguageMapLabelDecoder),
        $elm$core$Maybe$Nothing,
        A3(
          $author$project$IIIF$Utilities$required,
          "@id",
          A2(
            $elm$json$Json$Decode$map,
            $author$project$IIIF$Image$imageUriToInfoUri,
            A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$SharedDecoders$convertImageIdToImageUri, $elm$json$Json$Decode$string)
          ),
          $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFImage)
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemManifestDecoder = A2(
    $author$project$IIIF$Utilities$hardcoded,
    $elm$core$Maybe$Nothing,
    A4(
      $author$project$IIIF$Utilities$optional,
      "thumbnail",
      $elm$json$Json$Decode$maybe($author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoder),
      $elm$core$Maybe$Nothing,
      A2(
        $author$project$IIIF$Utilities$hardcoded,
        $elm$core$Maybe$Nothing,
        A2(
          $author$project$IIIF$Utilities$hardcoded,
          $elm$core$Maybe$Nothing,
          A4(
            $author$project$IIIF$Utilities$optional,
            "rendering",
            $elm$json$Json$Decode$maybe($author$project$IIIF$Decoders$V2PresentationDecoders$v2HomePageListDecoder),
            $elm$core$Maybe$Nothing,
            A2(
              $author$project$IIIF$Utilities$hardcoded,
              $elm$core$Maybe$Nothing,
              A2(
                $author$project$IIIF$Utilities$hardcoded,
                _List_Nil,
                A2(
                  $author$project$IIIF$Utilities$hardcoded,
                  $author$project$IIIF$Manifest$LayoutV2(1),
                  A4(
                    $author$project$IIIF$Utilities$optional,
                    "description",
                    $elm$json$Json$Decode$maybe($author$project$IIIF$Language$v2LanguageMapLabelDecoder),
                    $elm$core$Maybe$Nothing,
                    A2(
                      $author$project$IIIF$Utilities$hardcoded,
                      0,
                      A2(
                        $author$project$IIIF$Utilities$hardcoded,
                        _List_Nil,
                        A3(
                          $author$project$IIIF$Utilities$required,
                          "label",
                          $author$project$IIIF$Language$v2LanguageMapLabelDecoder,
                          A3(
                            $author$project$IIIF$Utilities$required,
                            "@id",
                            $elm$json$Json$Decode$string,
                            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$Manifest)
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemFromType = function(itemType) {
    switch (itemType) {
      case "sc:Collection":
        return A2(
          $elm$json$Json$Decode$map,
          $author$project$IIIF$Manifest$CollectionItem,
          $elm$json$Json$Decode$lazy(
            function(_v1) {
              return $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2iiifCollectionDecoder();
            }
          )
        );
      case "sc:Manifest":
        return A2($elm$json$Json$Decode$map, $author$project$IIIF$Manifest$ManifestItem, $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemManifestDecoder);
      default:
        return $elm$json$Json$Decode$fail("Unknown collection item type: " + itemType);
    }
  };
  function $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2iiifCollectionDecoder() {
    return A2(
      $author$project$IIIF$Utilities$custom,
      $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemsDecoder(),
      A4(
        $author$project$IIIF$Utilities$optional,
        "description",
        $elm$json$Json$Decode$maybe($author$project$IIIF$Language$v2LanguageMapLabelDecoder),
        $elm$core$Maybe$Nothing,
        A3(
          $author$project$IIIF$Utilities$required,
          "label",
          $author$project$IIIF$Language$v2LanguageMapLabelDecoder,
          A3(
            $author$project$IIIF$Utilities$required,
            "@id",
            $elm$json$Json$Decode$string,
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$Collection)
          )
        )
      )
    );
  }
  function $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemsDecoder() {
    return $elm$json$Json$Decode$oneOf(
      _List_fromArray(
        [
          A2(
            $elm$json$Json$Decode$field,
            "members",
            $elm$json$Json$Decode$list(
              $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemDecoder()
            )
          ),
          A3(
            $elm$json$Json$Decode$map2,
            F2(
              function(collections, manifests) {
                return _Utils_ap(collections, manifests);
              }
            ),
            $elm$json$Json$Decode$oneOf(
              _List_fromArray(
                [
                  A2(
                    $elm$json$Json$Decode$field,
                    "collections",
                    $elm$json$Json$Decode$list(
                      A2(
                        $elm$json$Json$Decode$map,
                        $author$project$IIIF$Manifest$CollectionItem,
                        $elm$json$Json$Decode$lazy(
                          function(_v2) {
                            return $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2iiifCollectionDecoder();
                          }
                        )
                      )
                    )
                  ),
                  $elm$json$Json$Decode$succeed(_List_Nil)
                ]
              )
            ),
            $elm$json$Json$Decode$oneOf(
              _List_fromArray(
                [
                  A2(
                    $elm$json$Json$Decode$field,
                    "manifests",
                    $elm$json$Json$Decode$list(
                      A2($elm$json$Json$Decode$map, $author$project$IIIF$Manifest$ManifestItem, $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemManifestDecoder)
                    )
                  ),
                  $elm$json$Json$Decode$succeed(_List_Nil)
                ]
              )
            )
          )
        ]
      )
    );
  }
  function $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemDecoder() {
    return A2(
      $elm$json$Json$Decode$andThen,
      $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemFromType,
      A2($elm$json$Json$Decode$field, "@type", $elm$json$Json$Decode$string)
    );
  }
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2iiifCollectionDecoder = $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2iiifCollectionDecoder();
  $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2iiifCollectionDecoder = function() {
    return $author$project$IIIF$Decoders$V2PresentationDecoders$v2iiifCollectionDecoder;
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemsDecoder = $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemsDecoder();
  $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemsDecoder = function() {
    return $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemsDecoder;
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemDecoder = $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemDecoder();
  $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2CollectionItemDecoder = function() {
    return $author$project$IIIF$Decoders$V2PresentationDecoders$v2CollectionItemDecoder;
  };
  var $author$project$IIIF$Language$LabelValue = F2(
    function(label, value) {
      return { f8: label, g8: value };
    }
  );
  var $author$project$IIIF$Language$v2LabelValueDecoder = A3(
    $author$project$IIIF$Utilities$required,
    "value",
    $author$project$IIIF$Language$v2LanguageMapLabelDecoder,
    A3(
      $author$project$IIIF$Utilities$required,
      "label",
      $author$project$IIIF$Language$v2LanguageMapLabelDecoder,
      $elm$json$Json$Decode$succeed($author$project$IIIF$Language$LabelValue)
    )
  );
  var $author$project$IIIF$Manifest$IIIFRange = F4(
    function(id, label, items, metadata) {
      return { f2: id, eE: items, f8: label, ds: metadata };
    }
  );
  var $author$project$IIIF$Manifest$RangeCanvas = function(a) {
    return { $: 0, a };
  };
  var $author$project$IIIF$Manifest$RangeRange = function(a) {
    return { $: 1, a };
  };
  function $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoderHelp() {
    return A4(
      $author$project$IIIF$Utilities$optional,
      "metadata",
      $elm$json$Json$Decode$list($author$project$IIIF$Language$v2LabelValueDecoder),
      _List_Nil,
      A2(
        $author$project$IIIF$Utilities$custom,
        $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeItemsDecoder(),
        A4(
          $author$project$IIIF$Utilities$optional,
          "label",
          $author$project$IIIF$Language$v2LanguageMapLabelDecoder,
          $author$project$IIIF$Decoders$V2PresentationDecoders$defaultLabelMap,
          A3(
            $author$project$IIIF$Utilities$required,
            "@id",
            $elm$json$Json$Decode$string,
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFRange)
          )
        )
      )
    );
  }
  function $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeItemsDecoder() {
    return A3(
      $elm$json$Json$Decode$map2,
      F2(
        function(subranges, canvases) {
          return _Utils_ap(
            A2($elm$core$List$map, $author$project$IIIF$Manifest$RangeRange, subranges),
            A2($elm$core$List$map, $author$project$IIIF$Manifest$RangeCanvas, canvases)
          );
        }
      ),
      $elm$json$Json$Decode$oneOf(
        _List_fromArray(
          [
            A2(
              $elm$json$Json$Decode$field,
              "ranges",
              $elm$json$Json$Decode$list(
                $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoder()
              )
            ),
            $elm$json$Json$Decode$succeed(_List_Nil)
          ]
        )
      ),
      $elm$json$Json$Decode$oneOf(
        _List_fromArray(
          [
            A2(
              $elm$json$Json$Decode$field,
              "canvases",
              $elm$json$Json$Decode$list($elm$json$Json$Decode$string)
            ),
            $elm$json$Json$Decode$succeed(_List_Nil)
          ]
        )
      )
    );
  }
  function $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoder() {
    return $elm$json$Json$Decode$lazy(
      function(_v0) {
        return $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoderHelp();
      }
    );
  }
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2RangeDecoderHelp = $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoderHelp();
  $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoderHelp = function() {
    return $author$project$IIIF$Decoders$V2PresentationDecoders$v2RangeDecoderHelp;
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2RangeItemsDecoder = $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeItemsDecoder();
  $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeItemsDecoder = function() {
    return $author$project$IIIF$Decoders$V2PresentationDecoders$v2RangeItemsDecoder;
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2RangeDecoder = $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoder();
  $author$project$IIIF$Decoders$V2PresentationDecoders$cyclic$v2RangeDecoder = function() {
    return $author$project$IIIF$Decoders$V2PresentationDecoders$v2RangeDecoder;
  };
  var $author$project$IIIF$Language$labelValueDecoder = A3(
    $author$project$IIIF$Utilities$required,
    "value",
    $author$project$IIIF$Language$languageMapLabelDecoder,
    A3(
      $author$project$IIIF$Utilities$required,
      "label",
      $author$project$IIIF$Language$languageMapLabelDecoder,
      $elm$json$Json$Decode$succeed($author$project$IIIF$Language$LabelValue)
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2RequiredStatement = $elm$json$Json$Decode$oneOf(
    _List_fromArray(
      [
        A2(
          $elm$json$Json$Decode$map,
          function(value) {
            return {
              f8: _List_fromArray(
                [
                  A2(
                    $author$project$IIIF$Language$LanguageValues,
                    8,
                    _List_fromArray(
                      ["Attribution"]
                    )
                  )
                ]
              ),
              g8: _List_fromArray(
                [
                  A2(
                    $author$project$IIIF$Language$LanguageValues,
                    8,
                    _List_fromArray(
                      [value]
                    )
                  )
                ]
              )
            };
          },
          $elm$json$Json$Decode$string
        ),
        $author$project$IIIF$Language$labelValueDecoder,
        $author$project$IIIF$Language$v2LabelValueDecoder
      ]
    )
  );
  var $elm$json$Json$Decode$index = _Json_decodeIndex;
  var $author$project$IIIF$Manifest$IIIFCanvas = F5(
    function(id, label, width, height, images) {
      return { cc: height, f2: id, ew: images, f8: label, cW: width };
    }
  );
  var $elm$json$Json$Decode$int = _Json_decodeInt;
  var $author$project$IIIF$Decoders$V2PresentationDecoders$unwrapDecoderLists = function(lists) {
    return $elm$json$Json$Decode$succeed(
      $elm$core$List$concat(lists)
    );
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoderVaryingType = function(imgType) {
    return A3(
      $author$project$IIIF$Utilities$requiredAt,
      _List_fromArray(
        ["service", "@context"]
      ),
      A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$V2PresentationDecoders$v2ServiceTypeDecoder, $elm$json$Json$Decode$string),
      A2(
        $author$project$IIIF$Utilities$hardcoded,
        imgType,
        A4(
          $author$project$IIIF$Utilities$optional,
          "label",
          $elm$json$Json$Decode$maybe($author$project$IIIF$Language$v2LanguageMapLabelDecoder),
          $elm$core$Maybe$Nothing,
          A3(
            $author$project$IIIF$Utilities$required,
            "@id",
            A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$SharedDecoders$convertImageIdToImageUri, $elm$json$Json$Decode$string),
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFImage)
          )
        )
      )
    );
  };
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2ChoiceObjectDecoder = A3(
    $elm$json$Json$Decode$map2,
    $elm$core$List$cons,
    A2(
      $elm$json$Json$Decode$at,
      _List_fromArray(
        ["default"]
      ),
      $author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoder
    ),
    A2(
      $elm$json$Json$Decode$at,
      _List_fromArray(
        ["item"]
      ),
      $elm$json$Json$Decode$list(
        $author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoderVaryingType(1)
      )
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2AnnotationListDecoder = $elm$json$Json$Decode$oneOf(
    _List_fromArray(
      [
        $elm$json$Json$Decode$list(
          A2(
            $elm$json$Json$Decode$at,
            _List_fromArray(
              ["resource"]
            ),
            $author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoder
          )
        ),
        A2(
          $elm$json$Json$Decode$andThen,
          $author$project$IIIF$Decoders$V2PresentationDecoders$unwrapDecoderLists,
          $elm$json$Json$Decode$list(
            A2(
              $elm$json$Json$Decode$at,
              _List_fromArray(
                ["resource"]
              ),
              $author$project$IIIF$Decoders$V2PresentationDecoders$v2ChoiceObjectDecoder
            )
          )
        )
      ]
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2CanvasDecoder = A3(
    $author$project$IIIF$Utilities$required,
    "images",
    $author$project$IIIF$Decoders$V2PresentationDecoders$v2AnnotationListDecoder,
    A3(
      $author$project$IIIF$Utilities$required,
      "height",
      $elm$json$Json$Decode$maybe($elm$json$Json$Decode$int),
      A3(
        $author$project$IIIF$Utilities$required,
        "width",
        $elm$json$Json$Decode$maybe($elm$json$Json$Decode$int),
        A4(
          $author$project$IIIF$Utilities$optional,
          "label",
          $elm$json$Json$Decode$maybe($author$project$IIIF$Language$v2LanguageMapLabelDecoder),
          $elm$core$Maybe$Nothing,
          A3(
            $author$project$IIIF$Utilities$required,
            "@id",
            $elm$json$Json$Decode$string,
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFCanvas)
          )
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2SequencesDecoder = A2(
    $elm$json$Json$Decode$index,
    0,
    A2(
      $elm$json$Json$Decode$at,
      _List_fromArray(
        ["canvases"]
      ),
      $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V2PresentationDecoders$v2CanvasDecoder)
    )
  );
  var $author$project$IIIF$Decoders$SharedDecoders$viewingDirectionValueConverter = function(direction) {
    var vDirection = (function() {
      switch (direction) {
        case "bottom-to-top":
          return 3;
        case "left-to-right":
          return 0;
        case "right-to-left":
          return 1;
        case "top-to-bottom":
          return 2;
        default:
          return 0;
      }
    })();
    return $elm$json$Json$Decode$succeed(vDirection);
  };
  var $author$project$IIIF$Decoders$SharedDecoders$viewingDirectionDecoder = A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$SharedDecoders$viewingDirectionValueConverter, $elm$json$Json$Decode$string);
  var $author$project$IIIF$Decoders$SharedDecoders$viewingHintValueConverter = function(hint) {
    var vHint = (function() {
      switch (hint) {
        case "continuous":
          return 2;
        case "facing-pages":
          return 6;
        case "individuals":
          return 1;
        case "multi-part":
          return 3;
        case "non-paged":
          return 4;
        case "paged":
          return 0;
        case "top":
          return 5;
        default:
          return 0;
      }
    })();
    return $elm$json$Json$Decode$succeed(vHint);
  };
  var $author$project$IIIF$Decoders$SharedDecoders$viewingHintDecoder = A2(
    $elm$json$Json$Decode$map,
    $author$project$IIIF$Manifest$LayoutV2,
    A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$SharedDecoders$viewingHintValueConverter, $elm$json$Json$Decode$string)
  );
  var $author$project$IIIF$Decoders$V2PresentationDecoders$v2iiifManifestDecoder = A4(
    $author$project$IIIF$Utilities$optional,
    "attribution",
    $elm$json$Json$Decode$maybe($author$project$IIIF$Decoders$V2PresentationDecoders$v2RequiredStatement),
    $elm$core$Maybe$Nothing,
    A4(
      $author$project$IIIF$Utilities$optional,
      "thumbnail",
      $elm$json$Json$Decode$maybe($author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoder),
      $elm$core$Maybe$Nothing,
      A2(
        $author$project$IIIF$Utilities$hardcoded,
        $elm$core$Maybe$Nothing,
        A4(
          $author$project$IIIF$Utilities$optional,
          "logo",
          $elm$json$Json$Decode$maybe($author$project$IIIF$Decoders$V2PresentationDecoders$v2ImageDecoder),
          $elm$core$Maybe$Nothing,
          A4(
            $author$project$IIIF$Utilities$optional,
            "rendering",
            $elm$json$Json$Decode$maybe($author$project$IIIF$Decoders$V2PresentationDecoders$v2HomePageListDecoder),
            $elm$core$Maybe$Nothing,
            A4(
              $author$project$IIIF$Utilities$optional,
              "structures",
              $elm$json$Json$Decode$maybe(
                $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V2PresentationDecoders$v2RangeDecoder)
              ),
              $elm$core$Maybe$Nothing,
              A3(
                $author$project$IIIF$Utilities$required,
                "sequences",
                $author$project$IIIF$Decoders$V2PresentationDecoders$v2SequencesDecoder,
                A4(
                  $author$project$IIIF$Utilities$optional,
                  "viewingHint",
                  $author$project$IIIF$Decoders$SharedDecoders$viewingHintDecoder,
                  $author$project$IIIF$Manifest$LayoutV2(1),
                  A4(
                    $author$project$IIIF$Utilities$optional,
                    "description",
                    $elm$json$Json$Decode$maybe($author$project$IIIF$Language$v2LanguageMapLabelDecoder),
                    $elm$core$Maybe$Nothing,
                    A4(
                      $author$project$IIIF$Utilities$optional,
                      "viewingDirection",
                      $author$project$IIIF$Decoders$SharedDecoders$viewingDirectionDecoder,
                      0,
                      A4(
                        $author$project$IIIF$Utilities$optional,
                        "metadata",
                        $elm$json$Json$Decode$list($author$project$IIIF$Language$v2LabelValueDecoder),
                        _List_Nil,
                        A3(
                          $author$project$IIIF$Utilities$required,
                          "label",
                          $author$project$IIIF$Language$v2LanguageMapLabelDecoder,
                          A3(
                            $author$project$IIIF$Utilities$required,
                            "@id",
                            $elm$json$Json$Decode$string,
                            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$Manifest)
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$ManifestDecoders$v2ResourceFromType = function(resourceType) {
    switch (resourceType) {
      case "sc:Collection":
        return A2(
          $elm$json$Json$Decode$map,
          A2(
            $elm$core$Basics$composeL,
            $author$project$IIIF$Manifest$ResourceCollection,
            $author$project$IIIF$Manifest$IIIFCollection(0)
          ),
          $author$project$IIIF$Decoders$V2PresentationDecoders$v2iiifCollectionDecoder
        );
      case "sc:Manifest":
        return A2(
          $elm$json$Json$Decode$map,
          A2(
            $elm$core$Basics$composeL,
            $author$project$IIIF$Manifest$ResourceManifest,
            $author$project$IIIF$Manifest$IIIFManifest(0)
          ),
          $author$project$IIIF$Decoders$V2PresentationDecoders$v2iiifManifestDecoder
        );
      default:
        return $elm$json$Json$Decode$fail("Unknown IIIF v2 resource type: " + resourceType);
    }
  };
  var $author$project$IIIF$Decoders$ManifestDecoders$v2ResourceTypeDecoder = A2(
    $elm$json$Json$Decode$andThen,
    $author$project$IIIF$Decoders$ManifestDecoders$v2ResourceFromType,
    A2($elm$json$Json$Decode$field, "@type", $elm$json$Json$Decode$string)
  );
  var $elm$core$List$isEmpty = function(xs) {
    if (!xs.b) {
      return true;
    } else {
      return false;
    }
  };
  var $elm$json$Json$Decode$map3 = _Json_map3;
  var $author$project$IIIF$Manifest$LayoutV3 = function(a) {
    return { $: 1, a };
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$defaultLabelMap = _List_fromArray(
    [
      A2(
        $author$project$IIIF$Language$LanguageValues,
        8,
        _List_fromArray(
          ["Homepage"]
        )
      )
    ]
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3HomePageDecoder = A4(
    $author$project$IIIF$Utilities$optional,
    "type",
    $author$project$IIIF$Decoders$SharedDecoders$resourceTypeDecoder,
    $author$project$IIIF$Manifest$OtherResource("Text"),
    A4(
      $author$project$IIIF$Utilities$optional,
      "format",
      $author$project$IIIF$Decoders$SharedDecoders$formatDecoder,
      $author$project$IIIF$Manifest$OtherFormat("text/html"),
      A4(
        $author$project$IIIF$Utilities$optional,
        "label",
        $author$project$IIIF$Language$languageMapLabelDecoder,
        $author$project$IIIF$Decoders$V3PresentationDecoders$defaultLabelMap,
        A3(
          $author$project$IIIF$Utilities$required,
          "id",
          $elm$json$Json$Decode$string,
          $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$HomePage)
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageUriDecoder = A2(
    $elm$json$Json$Decode$map,
    $author$project$IIIF$Image$imageUriToInfoUri,
    A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$SharedDecoders$convertImageIdToImageUri, $elm$json$Json$Decode$string)
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3LabelDecoder = $elm$json$Json$Decode$oneOf(
    _List_fromArray(
      [$author$project$IIIF$Language$languageMapLabelDecoder, $author$project$IIIF$Language$stringToLanguageMapLabelDecoder]
    )
  );
  var $author$project$IIIF$Decoders$SharedDecoders$serviceTypeDecoder = function(val) {
    return $elm$json$Json$Decode$succeed(
      $author$project$IIIF$Decoders$SharedDecoders$serviceTypeStringToService(val)
    );
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3ServiceTypeDecoder = A2(
    $elm$json$Json$Decode$andThen,
    $author$project$IIIF$Decoders$SharedDecoders$serviceTypeDecoder,
    $elm$json$Json$Decode$oneOf(
      _List_fromArray(
        [
          A2($elm$json$Json$Decode$field, "@type", $elm$json$Json$Decode$string),
          A2($elm$json$Json$Decode$field, "type", $elm$json$Json$Decode$string)
        ]
      )
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageDecoder = function(imageType) {
    return A4(
      $author$project$IIIF$Utilities$optional,
      "service",
      $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V3PresentationDecoders$v3ServiceTypeDecoder),
      _List_Nil,
      A2(
        $author$project$IIIF$Utilities$hardcoded,
        imageType,
        A4(
          $author$project$IIIF$Utilities$optional,
          "label",
          $elm$json$Json$Decode$maybe($author$project$IIIF$Decoders$V3PresentationDecoders$v3LabelDecoder),
          $elm$core$Maybe$Nothing,
          A3(
            $author$project$IIIF$Utilities$required,
            "id",
            $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageUriDecoder,
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFImage)
          )
        )
      )
    );
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemManifestDecoder = A2(
    $author$project$IIIF$Utilities$hardcoded,
    $elm$core$Maybe$Nothing,
    A4(
      $author$project$IIIF$Utilities$optional,
      "thumbnail",
      $elm$json$Json$Decode$maybe(
        $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageDecoder(0)
      ),
      $elm$core$Maybe$Nothing,
      A2(
        $author$project$IIIF$Utilities$hardcoded,
        $elm$core$Maybe$Nothing,
        A2(
          $author$project$IIIF$Utilities$hardcoded,
          $elm$core$Maybe$Nothing,
          A4(
            $author$project$IIIF$Utilities$optional,
            "homepage",
            $elm$json$Json$Decode$maybe(
              $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V3PresentationDecoders$v3HomePageDecoder)
            ),
            $elm$core$Maybe$Nothing,
            A2(
              $author$project$IIIF$Utilities$hardcoded,
              $elm$core$Maybe$Nothing,
              A2(
                $author$project$IIIF$Utilities$hardcoded,
                _List_Nil,
                A2(
                  $author$project$IIIF$Utilities$hardcoded,
                  $author$project$IIIF$Manifest$LayoutV3(
                    _List_fromArray(
                      [5]
                    )
                  ),
                  A4(
                    $author$project$IIIF$Utilities$optional,
                    "summary",
                    $elm$json$Json$Decode$maybe($author$project$IIIF$Language$languageMapLabelDecoder),
                    $elm$core$Maybe$Nothing,
                    A2(
                      $author$project$IIIF$Utilities$hardcoded,
                      0,
                      A2(
                        $author$project$IIIF$Utilities$hardcoded,
                        _List_Nil,
                        A3(
                          $author$project$IIIF$Utilities$required,
                          "label",
                          $author$project$IIIF$Decoders$V3PresentationDecoders$v3LabelDecoder,
                          A3(
                            $author$project$IIIF$Utilities$required,
                            "id",
                            $elm$json$Json$Decode$string,
                            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$Manifest)
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemFromType = function(itemType) {
    switch (itemType) {
      case "Collection":
        return A2(
          $elm$json$Json$Decode$map,
          $author$project$IIIF$Manifest$CollectionItem,
          $elm$json$Json$Decode$lazy(
            function(_v1) {
              return $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3iiifCollectionDecoder();
            }
          )
        );
      case "Manifest":
        return A2($elm$json$Json$Decode$map, $author$project$IIIF$Manifest$ManifestItem, $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemManifestDecoder);
      default:
        return $elm$json$Json$Decode$fail("Unknown collection item type: " + itemType);
    }
  };
  function $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3iiifCollectionDecoder() {
    return A2(
      $author$project$IIIF$Utilities$custom,
      $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemsDecoder(),
      A4(
        $author$project$IIIF$Utilities$optional,
        "summary",
        $elm$json$Json$Decode$maybe($author$project$IIIF$Language$languageMapLabelDecoder),
        $elm$core$Maybe$Nothing,
        A3(
          $author$project$IIIF$Utilities$required,
          "label",
          $author$project$IIIF$Decoders$V3PresentationDecoders$v3LabelDecoder,
          A3(
            $author$project$IIIF$Utilities$required,
            "id",
            $elm$json$Json$Decode$string,
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$Collection)
          )
        )
      )
    );
  }
  function $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemsDecoder() {
    return A4(
      $elm$json$Json$Decode$map3,
      F3(
        function(items, collections, manifests) {
          return $elm$core$List$isEmpty(items) ? _Utils_ap(collections, manifests) : _Utils_ap(
            items,
            _Utils_ap(collections, manifests)
          );
        }
      ),
      $elm$json$Json$Decode$oneOf(
        _List_fromArray(
          [
            A2(
              $elm$json$Json$Decode$field,
              "items",
              $elm$json$Json$Decode$list(
                $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemDecoder()
              )
            ),
            $elm$json$Json$Decode$succeed(_List_Nil)
          ]
        )
      ),
      $elm$json$Json$Decode$oneOf(
        _List_fromArray(
          [
            A2(
              $elm$json$Json$Decode$field,
              "collections",
              $elm$json$Json$Decode$list(
                A2(
                  $elm$json$Json$Decode$map,
                  $author$project$IIIF$Manifest$CollectionItem,
                  $elm$json$Json$Decode$lazy(
                    function(_v2) {
                      return $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3iiifCollectionDecoder();
                    }
                  )
                )
              )
            ),
            $elm$json$Json$Decode$succeed(_List_Nil)
          ]
        )
      ),
      $elm$json$Json$Decode$oneOf(
        _List_fromArray(
          [
            A2(
              $elm$json$Json$Decode$field,
              "manifests",
              $elm$json$Json$Decode$list(
                A2($elm$json$Json$Decode$map, $author$project$IIIF$Manifest$ManifestItem, $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemManifestDecoder)
              )
            ),
            $elm$json$Json$Decode$succeed(_List_Nil)
          ]
        )
      )
    );
  }
  function $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemDecoder() {
    return A2(
      $elm$json$Json$Decode$andThen,
      $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemFromType,
      A2($elm$json$Json$Decode$field, "type", $elm$json$Json$Decode$string)
    );
  }
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3iiifCollectionDecoder = $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3iiifCollectionDecoder();
  $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3iiifCollectionDecoder = function() {
    return $author$project$IIIF$Decoders$V3PresentationDecoders$v3iiifCollectionDecoder;
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemsDecoder = $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemsDecoder();
  $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemsDecoder = function() {
    return $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemsDecoder;
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemDecoder = $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemDecoder();
  $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3CollectionItemDecoder = function() {
    return $author$project$IIIF$Decoders$V3PresentationDecoders$v3CollectionItemDecoder;
  };
  var $author$project$IIIF$Decoders$SharedDecoders$behaviourValueConverter = function(behaviour) {
    var vBehaviour = (function() {
      switch (behaviour) {
        case "auto-advance":
          return 0;
        case "continuous":
          return 6;
        case "facing-pages":
          return 8;
        case "hidden":
          return 15;
        case "individuals":
          return 5;
        case "multi-part":
          return 10;
        case "no-auto-advance":
          return 1;
        case "no-nav":
          return 14;
        case "no-repeat":
          return 3;
        case "non-paged":
          return 9;
        case "paged":
          return 7;
        case "repeat":
          return 2;
        case "sequence":
          return 12;
        case "thumbnail-nav":
          return 13;
        case "together":
          return 11;
        case "unordered":
          return 4;
        default:
          return 7;
      }
    })();
    return $elm$json$Json$Decode$succeed(vBehaviour);
  };
  var $author$project$IIIF$Decoders$SharedDecoders$behaviourDecoder = A2(
    $elm$json$Json$Decode$map,
    $author$project$IIIF$Manifest$LayoutV3,
    $elm$json$Json$Decode$list(
      A2($elm$json$Json$Decode$andThen, $author$project$IIIF$Decoders$SharedDecoders$behaviourValueConverter, $elm$json$Json$Decode$string)
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3ChoiceBodyDecoder = A2(
    $elm$json$Json$Decode$at,
    _List_fromArray(
      ["body", "items"]
    ),
    $elm$json$Json$Decode$list(
      $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageDecoder(1)
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationImageDecoder = function(imageUrl) {
    var _v0 = $author$project$IIIF$Image$parseIiifImageAddress(imageUrl);
    if (!_v0.$) {
      return A2(
        $elm$json$Json$Decode$map,
        $elm$core$List$singleton,
        A2(
          $elm$json$Json$Decode$field,
          "body",
          $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageDecoder(0)
        )
      );
    } else {
      return $elm$json$Json$Decode$fail("Could not decode image url");
    }
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageBodyDecoder = A2(
    $elm$json$Json$Decode$andThen,
    $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationImageDecoder,
    A2(
      $elm$json$Json$Decode$at,
      _List_fromArray(
        ["body", "id"]
      ),
      $elm$json$Json$Decode$string
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationChoiceTypeDecoder = function(annotType) {
    return annotType === "Choice" ? $author$project$IIIF$Decoders$V3PresentationDecoders$v3ChoiceBodyDecoder : $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageBodyDecoder;
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationBodyDecoder = A2(
    $elm$json$Json$Decode$andThen,
    $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationChoiceTypeDecoder,
    A2(
      $elm$json$Json$Decode$at,
      _List_fromArray(
        ["body", "type"]
      ),
      $elm$json$Json$Decode$string
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationPageDecoder = A2(
    $elm$json$Json$Decode$at,
    _List_fromArray(
      ["items"]
    ),
    A2($elm$json$Json$Decode$index, 0, $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationBodyDecoder)
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3CanvasDecoder = A3(
    $author$project$IIIF$Utilities$required,
    "items",
    A2($elm$json$Json$Decode$index, 0, $author$project$IIIF$Decoders$V3PresentationDecoders$v3AnnotationPageDecoder),
    A3(
      $author$project$IIIF$Utilities$required,
      "height",
      $elm$json$Json$Decode$maybe($elm$json$Json$Decode$int),
      A3(
        $author$project$IIIF$Utilities$required,
        "width",
        $elm$json$Json$Decode$maybe($elm$json$Json$Decode$int),
        A4(
          $author$project$IIIF$Utilities$optional,
          "label",
          $elm$json$Json$Decode$maybe($author$project$IIIF$Language$languageMapLabelDecoder),
          $elm$core$Maybe$Nothing,
          A3(
            $author$project$IIIF$Utilities$required,
            "id",
            $elm$json$Json$Decode$string,
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFCanvas)
          )
        )
      )
    )
  );
  var $author$project$IIIF$Manifest$IIIFProvider = F4(
    function(id, label, homepage, logo) {
      return { cd: homepage, f2: id, f8: label, ci: logo };
    }
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3ProviderDecoder = A4(
    $author$project$IIIF$Utilities$optional,
    "logo",
    $elm$json$Json$Decode$maybe(
      $elm$json$Json$Decode$list(
        $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageDecoder(0)
      )
    ),
    $elm$core$Maybe$Nothing,
    A4(
      $author$project$IIIF$Utilities$optional,
      "homepage",
      $elm$json$Json$Decode$maybe(
        $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V3PresentationDecoders$v3HomePageDecoder)
      ),
      $elm$core$Maybe$Nothing,
      A3(
        $author$project$IIIF$Utilities$required,
        "label",
        $author$project$IIIF$Language$languageMapLabelDecoder,
        A3(
          $author$project$IIIF$Utilities$required,
          "id",
          $elm$json$Json$Decode$string,
          $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFProvider)
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3RangeItemFromType = function(itemType) {
    switch (itemType) {
      case "Canvas":
        return A2(
          $elm$json$Json$Decode$map,
          $author$project$IIIF$Manifest$RangeCanvas,
          A2($elm$json$Json$Decode$field, "id", $elm$json$Json$Decode$string)
        );
      case "Range":
        return A2(
          $elm$json$Json$Decode$map,
          $author$project$IIIF$Manifest$RangeRange,
          $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeDecoder()
        );
      default:
        return $elm$json$Json$Decode$fail("Unsupported range item type");
    }
  };
  function $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeDecoder() {
    return A4(
      $author$project$IIIF$Utilities$optional,
      "metadata",
      $elm$json$Json$Decode$list($author$project$IIIF$Language$labelValueDecoder),
      _List_Nil,
      A4(
        $author$project$IIIF$Utilities$optional,
        "items",
        $elm$json$Json$Decode$list(
          $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeItemDecoder()
        ),
        _List_Nil,
        A4(
          $author$project$IIIF$Utilities$optional,
          "label",
          $author$project$IIIF$Language$languageMapLabelDecoder,
          $author$project$IIIF$Decoders$V3PresentationDecoders$defaultLabelMap,
          A3(
            $author$project$IIIF$Utilities$required,
            "id",
            $elm$json$Json$Decode$string,
            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$IIIFRange)
          )
        )
      )
    );
  }
  function $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeItemDecoder() {
    return A2(
      $elm$json$Json$Decode$andThen,
      $author$project$IIIF$Decoders$V3PresentationDecoders$v3RangeItemFromType,
      A2($elm$json$Json$Decode$field, "type", $elm$json$Json$Decode$string)
    );
  }
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3RangeDecoder = $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeDecoder();
  $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeDecoder = function() {
    return $author$project$IIIF$Decoders$V3PresentationDecoders$v3RangeDecoder;
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3RangeItemDecoder = $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeItemDecoder();
  $author$project$IIIF$Decoders$V3PresentationDecoders$cyclic$v3RangeItemDecoder = function() {
    return $author$project$IIIF$Decoders$V3PresentationDecoders$v3RangeItemDecoder;
  };
  var $author$project$IIIF$Decoders$V3PresentationDecoders$v3iiifManifestDecoder = A4(
    $author$project$IIIF$Utilities$optional,
    "requiredStatement",
    $elm$json$Json$Decode$maybe($author$project$IIIF$Language$labelValueDecoder),
    $elm$core$Maybe$Nothing,
    A4(
      $author$project$IIIF$Utilities$optional,
      "thumbnail",
      $elm$json$Json$Decode$maybe(
        $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageDecoder(0)
      ),
      $elm$core$Maybe$Nothing,
      A4(
        $author$project$IIIF$Utilities$optional,
        "provider",
        $elm$json$Json$Decode$maybe(
          $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V3PresentationDecoders$v3ProviderDecoder)
        ),
        $elm$core$Maybe$Nothing,
        A4(
          $author$project$IIIF$Utilities$optional,
          "logo",
          $elm$json$Json$Decode$maybe(
            $author$project$IIIF$Decoders$V3PresentationDecoders$v3ImageDecoder(0)
          ),
          $elm$core$Maybe$Nothing,
          A4(
            $author$project$IIIF$Utilities$optional,
            "homepage",
            $elm$json$Json$Decode$maybe(
              $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V3PresentationDecoders$v3HomePageDecoder)
            ),
            $elm$core$Maybe$Nothing,
            A4(
              $author$project$IIIF$Utilities$optional,
              "structures",
              $elm$json$Json$Decode$maybe(
                $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V3PresentationDecoders$v3RangeDecoder)
              ),
              $elm$core$Maybe$Nothing,
              A3(
                $author$project$IIIF$Utilities$required,
                "items",
                $elm$json$Json$Decode$list($author$project$IIIF$Decoders$V3PresentationDecoders$v3CanvasDecoder),
                A4(
                  $author$project$IIIF$Utilities$optional,
                  "behavior",
                  $author$project$IIIF$Decoders$SharedDecoders$behaviourDecoder,
                  $author$project$IIIF$Manifest$LayoutV3(
                    _List_fromArray(
                      [5]
                    )
                  ),
                  A4(
                    $author$project$IIIF$Utilities$optional,
                    "summary",
                    $elm$json$Json$Decode$maybe($author$project$IIIF$Language$languageMapLabelDecoder),
                    $elm$core$Maybe$Nothing,
                    A4(
                      $author$project$IIIF$Utilities$optional,
                      "viewingDirection",
                      $author$project$IIIF$Decoders$SharedDecoders$viewingDirectionDecoder,
                      0,
                      A4(
                        $author$project$IIIF$Utilities$optional,
                        "metadata",
                        $elm$json$Json$Decode$list($author$project$IIIF$Language$labelValueDecoder),
                        _List_Nil,
                        A3(
                          $author$project$IIIF$Utilities$required,
                          "label",
                          $author$project$IIIF$Decoders$V3PresentationDecoders$v3LabelDecoder,
                          A3(
                            $author$project$IIIF$Utilities$required,
                            "id",
                            $elm$json$Json$Decode$string,
                            $elm$json$Json$Decode$succeed($author$project$IIIF$Manifest$Manifest)
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    )
  );
  var $author$project$IIIF$Decoders$ManifestDecoders$v3ResourceFromType = function(resourceType) {
    switch (resourceType) {
      case "Collection":
        return A2(
          $elm$json$Json$Decode$map,
          A2(
            $elm$core$Basics$composeL,
            $author$project$IIIF$Manifest$ResourceCollection,
            $author$project$IIIF$Manifest$IIIFCollection(1)
          ),
          $author$project$IIIF$Decoders$V3PresentationDecoders$v3iiifCollectionDecoder
        );
      case "Manifest":
        return A2(
          $elm$json$Json$Decode$map,
          A2(
            $elm$core$Basics$composeL,
            $author$project$IIIF$Manifest$ResourceManifest,
            $author$project$IIIF$Manifest$IIIFManifest(1)
          ),
          $author$project$IIIF$Decoders$V3PresentationDecoders$v3iiifManifestDecoder
        );
      default:
        return $elm$json$Json$Decode$fail("Unknown IIIF v3 resource type: " + resourceType);
    }
  };
  var $author$project$IIIF$Decoders$ManifestDecoders$v3ResourceTypeDecoder = A2(
    $elm$json$Json$Decode$andThen,
    $author$project$IIIF$Decoders$ManifestDecoders$v3ResourceFromType,
    A2($elm$json$Json$Decode$field, "type", $elm$json$Json$Decode$string)
  );
  var $author$project$IIIF$Decoders$ManifestDecoders$resourceContextListDecoder = function(contextValues) {
    return A2($elm$core$List$member, $author$project$IIIF$Manifest$iiifV3PresentationContextString, contextValues) ? $author$project$IIIF$Decoders$ManifestDecoders$v3ResourceTypeDecoder : $author$project$IIIF$Decoders$ManifestDecoders$v2ResourceTypeDecoder;
  };
  var $author$project$IIIF$Decoders$ManifestDecoders$resourceContextStringDecoder = function(contextValue) {
    return _Utils_eq(contextValue, $author$project$IIIF$Manifest$iiifV3PresentationContextString) ? $author$project$IIIF$Decoders$ManifestDecoders$v3ResourceTypeDecoder : $author$project$IIIF$Decoders$ManifestDecoders$v2ResourceTypeDecoder;
  };
  var $author$project$IIIF$Decoders$ManifestDecoders$resourceDecoder = $elm$json$Json$Decode$oneOf(
    _List_fromArray(
      [
        A2(
          $elm$json$Json$Decode$andThen,
          $author$project$IIIF$Decoders$ManifestDecoders$resourceContextStringDecoder,
          A2($elm$json$Json$Decode$field, "@context", $elm$json$Json$Decode$string)
        ),
        A2(
          $elm$json$Json$Decode$andThen,
          $author$project$IIIF$Decoders$ManifestDecoders$resourceContextListDecoder,
          A2(
            $elm$json$Json$Decode$field,
            "@context",
            $elm$json$Json$Decode$list($elm$json$Json$Decode$string)
          )
        )
      ]
    )
  );
  var $author$project$IIIF$Request$requestResource = F3(
    function(responseMsg, acceptHeaders, url) {
      return A3(
        $author$project$IIIF$Request$request,
        acceptHeaders,
        A2($jzxhuang$http_extras$Http$Detailed$expectJson, responseMsg, $author$project$IIIF$Decoders$ManifestDecoders$resourceDecoder),
        url
      );
    }
  );
  var $author$project$Filters$resetFilters = { c_: false, bR: 10, bS: 15, bW: 0, c4: false, bX: 0, c5: false, bY: 0, c6: false, bZ: 0, c7: false, b_: 1, c9: false, da: false, b$: "#ffffff", b0: "#ffffff", b1: 24, b2: 128, db: false, b3: "gray", b4: 1, dd: false, de: false, b5: "sharpen", di: false, ca: 1, dl: false, dm: false, ce: 0, dn: false, $7: false, dt: false, cl: 3, cm: "erode", dw: false, cn: 1, dB: false, cv: "pca-rgb", cw: 1, dE: false, cx: 1, cy: "rg", cz: 1, cD: 0, cH: 0, dG: false, cP: 128, dP: false, cS: 1, dQ: false, cU: 0, dR: false };
  var $author$project$Main$init = function(flags) {
    var sidebarState = flags.dI ? 1 : 0;
    var manifestUrl = flags.dx;
    return _Utils_Tuple2(
      { aG: flags.aG, d4: $elm$core$Dict$empty, bq: $elm$core$Maybe$Nothing, br: true, c8: 400, dc: 0, bu: $elm$core$Set$empty, el: $author$project$Filters$resetFilters, b9: false, ax: false, dr: false, gb: manifestUrl, cs: false, ao: 0, ct: false, cu: true, dA: _List_Nil, bD: $elm$core$Maybe$Nothing, e_: $elm$core$Dict$empty, O: $author$project$Model$ResourceNotRequested, aR: $author$project$Model$NotRequested, V: $elm$core$Maybe$Nothing, fa: $elm$core$Maybe$Nothing, bG: false, cJ: flags.cJ, bH: $elm$core$Maybe$Nothing, D: sidebarState, dJ: 320, aE: false, fn: _List_Nil, bN: 0, fy: 1 },
      $elm$core$Platform$Cmd$batch(
        _List_fromArray(
          [
            A3($author$project$IIIF$Request$requestResource, $author$project$Msg$ServerRespondedWithResource, flags.aG, manifestUrl),
            A2(
              $elm$core$Task$perform,
              function(_v0) {
                return $author$project$Msg$SetResponseLoading;
              },
              $elm$core$Task$succeed(0)
            )
          ]
        )
      )
    );
  };
  var $author$project$Msg$ClientNotifiedFullscreenChanged = function(a) {
    return { $: 0, a };
  };
  var $author$project$Msg$ClientNotifiedPageChanged = function(a) {
    return { $: 11, a };
  };
  var $author$project$Msg$UserChangedZoomLevel = function(a) {
    return { $: 42, a };
  };
  var $author$project$Msg$UserDraggedCollectionSidebarResize = function(a) {
    return { $: 9, a };
  };
  var $author$project$Msg$UserDraggedSidebarResize = function(a) {
    return { $: 39, a };
  };
  var $author$project$Msg$UserEndedCollectionSidebarResize = { $: 10 };
  var $author$project$Msg$UserEndedSidebarResize = { $: 40 };
  var $author$project$Msg$ViewerLoadingChanged = function(a) {
    return { $: 38, a };
  };
  var $elm$core$Platform$Sub$batch = _Platform_batch;
  var $author$project$Main$fullscreenChanged = _Platform_incomingPort("fullscreenChanged", $elm$json$Json$Decode$bool);
  var $elm$core$Platform$Sub$none = $elm$core$Platform$Sub$batch(_List_Nil);
  var $elm$browser$Browser$Events$MySub = F3(
    function(a, b, c) {
      return { $: 0, a, b, c };
    }
  );
  var $elm$browser$Browser$Events$State = F2(
    function(subs, pids) {
      return { eT: pids, fi: subs };
    }
  );
  var $elm$browser$Browser$Events$init = $elm$core$Task$succeed(
    A2($elm$browser$Browser$Events$State, _List_Nil, $elm$core$Dict$empty)
  );
  var $elm$browser$Browser$Events$nodeToKey = function(node) {
    if (!node) {
      return "d_";
    } else {
      return "w_";
    }
  };
  var $elm$browser$Browser$Events$addKey = function(sub) {
    var node = sub.a;
    var name = sub.b;
    return _Utils_Tuple2(
      _Utils_ap(
        $elm$browser$Browser$Events$nodeToKey(node),
        name
      ),
      sub
    );
  };
  var $elm$core$Dict$foldl = F3(
    function(func, acc, dict) {
      foldl:
        while (true) {
          if (dict.$ === -2) {
            return acc;
          } else {
            var key = dict.b;
            var value = dict.c;
            var left = dict.d;
            var right = dict.e;
            var $temp$func = func, $temp$acc = A3(
              func,
              key,
              value,
              A3($elm$core$Dict$foldl, func, acc, left)
            ), $temp$dict = right;
            func = $temp$func;
            acc = $temp$acc;
            dict = $temp$dict;
            continue foldl;
          }
        }
    }
  );
  var $elm$core$Dict$merge = F6(
    function(leftStep, bothStep, rightStep, leftDict, rightDict, initialResult) {
      var stepState = F3(
        function(rKey, rValue, _v0) {
          stepState:
            while (true) {
              var list = _v0.a;
              var result = _v0.b;
              if (!list.b) {
                return _Utils_Tuple2(
                  list,
                  A3(rightStep, rKey, rValue, result)
                );
              } else {
                var _v2 = list.a;
                var lKey = _v2.a;
                var lValue = _v2.b;
                var rest = list.b;
                if (_Utils_cmp(lKey, rKey) < 0) {
                  var $temp$rKey = rKey, $temp$rValue = rValue, $temp$_v0 = _Utils_Tuple2(
                    rest,
                    A3(leftStep, lKey, lValue, result)
                  );
                  rKey = $temp$rKey;
                  rValue = $temp$rValue;
                  _v0 = $temp$_v0;
                  continue stepState;
                } else {
                  if (_Utils_cmp(lKey, rKey) > 0) {
                    return _Utils_Tuple2(
                      list,
                      A3(rightStep, rKey, rValue, result)
                    );
                  } else {
                    return _Utils_Tuple2(
                      rest,
                      A4(bothStep, lKey, lValue, rValue, result)
                    );
                  }
                }
              }
            }
        }
      );
      var _v3 = A3(
        $elm$core$Dict$foldl,
        stepState,
        _Utils_Tuple2(
          $elm$core$Dict$toList(leftDict),
          initialResult
        ),
        rightDict
      );
      var leftovers = _v3.a;
      var intermediateResult = _v3.b;
      return A3(
        $elm$core$List$foldl,
        F2(
          function(_v4, result) {
            var k = _v4.a;
            var v = _v4.b;
            return A3(leftStep, k, v, result);
          }
        ),
        intermediateResult,
        leftovers
      );
    }
  );
  var $elm$browser$Browser$Events$Event = F2(
    function(key, event) {
      return { eh: event, eG: key };
    }
  );
  var $elm$browser$Browser$Events$spawn = F3(
    function(router, key, _v0) {
      var node = _v0.a;
      var name = _v0.b;
      var actualNode = (function() {
        if (!node) {
          return _Browser_doc;
        } else {
          return _Browser_window;
        }
      })();
      return A2(
        $elm$core$Task$map,
        function(value) {
          return _Utils_Tuple2(key, value);
        },
        A3(
          _Browser_on,
          actualNode,
          name,
          function(event) {
            return A2(
              $elm$core$Platform$sendToSelf,
              router,
              A2($elm$browser$Browser$Events$Event, key, event)
            );
          }
        )
      );
    }
  );
  var $elm$core$Dict$union = F2(
    function(t1, t2) {
      return A3($elm$core$Dict$foldl, $elm$core$Dict$insert, t2, t1);
    }
  );
  var $elm$browser$Browser$Events$onEffects = F3(
    function(router, subs, state) {
      var stepRight = F3(
        function(key, sub, _v6) {
          var deads = _v6.a;
          var lives = _v6.b;
          var news = _v6.c;
          return _Utils_Tuple3(
            deads,
            lives,
            A2(
              $elm$core$List$cons,
              A3($elm$browser$Browser$Events$spawn, router, key, sub),
              news
            )
          );
        }
      );
      var stepLeft = F3(
        function(_v4, pid, _v5) {
          var deads = _v5.a;
          var lives = _v5.b;
          var news = _v5.c;
          return _Utils_Tuple3(
            A2($elm$core$List$cons, pid, deads),
            lives,
            news
          );
        }
      );
      var stepBoth = F4(
        function(key, pid, _v2, _v3) {
          var deads = _v3.a;
          var lives = _v3.b;
          var news = _v3.c;
          return _Utils_Tuple3(
            deads,
            A3($elm$core$Dict$insert, key, pid, lives),
            news
          );
        }
      );
      var newSubs = A2($elm$core$List$map, $elm$browser$Browser$Events$addKey, subs);
      var _v0 = A6(
        $elm$core$Dict$merge,
        stepLeft,
        stepBoth,
        stepRight,
        state.eT,
        $elm$core$Dict$fromList(newSubs),
        _Utils_Tuple3(_List_Nil, $elm$core$Dict$empty, _List_Nil)
      );
      var deadPids = _v0.a;
      var livePids = _v0.b;
      var makeNewPids = _v0.c;
      return A2(
        $elm$core$Task$andThen,
        function(pids) {
          return $elm$core$Task$succeed(
            A2(
              $elm$browser$Browser$Events$State,
              newSubs,
              A2(
                $elm$core$Dict$union,
                livePids,
                $elm$core$Dict$fromList(pids)
              )
            )
          );
        },
        A2(
          $elm$core$Task$andThen,
          function(_v1) {
            return $elm$core$Task$sequence(makeNewPids);
          },
          $elm$core$Task$sequence(
            A2($elm$core$List$map, $elm$core$Process$kill, deadPids)
          )
        )
      );
    }
  );
  var $elm$browser$Browser$Events$onSelfMsg = F3(
    function(router, _v0, state) {
      var key = _v0.eG;
      var event = _v0.eh;
      var toMessage = function(_v2) {
        var subKey = _v2.a;
        var _v3 = _v2.b;
        var node = _v3.a;
        var name = _v3.b;
        var decoder = _v3.c;
        return _Utils_eq(subKey, key) ? A2(_Browser_decodeEvent, decoder, event) : $elm$core$Maybe$Nothing;
      };
      var messages = A2($elm$core$List$filterMap, toMessage, state.fi);
      return A2(
        $elm$core$Task$andThen,
        function(_v1) {
          return $elm$core$Task$succeed(state);
        },
        $elm$core$Task$sequence(
          A2(
            $elm$core$List$map,
            $elm$core$Platform$sendToApp(router),
            messages
          )
        )
      );
    }
  );
  var $elm$browser$Browser$Events$subMap = F2(
    function(func, _v0) {
      var node = _v0.a;
      var name = _v0.b;
      var decoder = _v0.c;
      return A3(
        $elm$browser$Browser$Events$MySub,
        node,
        name,
        A2($elm$json$Json$Decode$map, func, decoder)
      );
    }
  );
  _Platform_effectManagers["Browser.Events"] = _Platform_createManager($elm$browser$Browser$Events$init, $elm$browser$Browser$Events$onEffects, $elm$browser$Browser$Events$onSelfMsg, 0, $elm$browser$Browser$Events$subMap);
  var $elm$browser$Browser$Events$subscription = _Platform_leaf("Browser.Events");
  var $elm$browser$Browser$Events$on = F3(
    function(node, name, decoder) {
      return $elm$browser$Browser$Events$subscription(
        A3($elm$browser$Browser$Events$MySub, node, name, decoder)
      );
    }
  );
  var $elm$browser$Browser$Events$onMouseMove = A2($elm$browser$Browser$Events$on, 0, "mousemove");
  var $elm$browser$Browser$Events$onMouseUp = A2($elm$browser$Browser$Events$on, 0, "mouseup");
  var $author$project$Main$pageIndexChanged = _Platform_incomingPort("pageIndexChanged", $elm$json$Json$Decode$int);
  var $author$project$Main$viewerLoadingChanged = _Platform_incomingPort("viewerLoadingChanged", $elm$json$Json$Decode$bool);
  var $elm$json$Json$Decode$float = _Json_decodeFloat;
  var $author$project$Main$zoomChanged = _Platform_incomingPort("zoomChanged", $elm$json$Json$Decode$float);
  var $author$project$Main$subscriptions = function(model) {
    return $elm$core$Platform$Sub$batch(
      _List_fromArray(
        [
          $author$project$Main$pageIndexChanged($author$project$Msg$ClientNotifiedPageChanged),
          $author$project$Main$fullscreenChanged($author$project$Msg$ClientNotifiedFullscreenChanged),
          $author$project$Main$zoomChanged($author$project$Msg$UserChangedZoomLevel),
          $author$project$Main$viewerLoadingChanged($author$project$Msg$ViewerLoadingChanged),
          (function() {
            var _v0 = model.bH;
            if (!_v0.$) {
              return $elm$core$Platform$Sub$batch(
                _List_fromArray(
                  [
                    $elm$browser$Browser$Events$onMouseMove(
                      A2(
                        $elm$json$Json$Decode$map,
                        $author$project$Msg$UserDraggedSidebarResize,
                        A2($elm$json$Json$Decode$field, "clientX", $elm$json$Json$Decode$int)
                      )
                    ),
                    $elm$browser$Browser$Events$onMouseUp(
                      $elm$json$Json$Decode$succeed($author$project$Msg$UserEndedSidebarResize)
                    )
                  ]
                )
              );
            } else {
              return $elm$core$Platform$Sub$none;
            }
          })(),
          (function() {
            var _v1 = model.bq;
            if (!_v1.$) {
              return $elm$core$Platform$Sub$batch(
                _List_fromArray(
                  [
                    $elm$browser$Browser$Events$onMouseMove(
                      A2(
                        $elm$json$Json$Decode$map,
                        $author$project$Msg$UserDraggedCollectionSidebarResize,
                        A2($elm$json$Json$Decode$field, "clientX", $elm$json$Json$Decode$int)
                      )
                    ),
                    $elm$browser$Browser$Events$onMouseUp(
                      $elm$json$Json$Decode$succeed($author$project$Msg$UserEndedCollectionSidebarResize)
                    )
                  ]
                )
              );
            } else {
              return $elm$core$Platform$Sub$none;
            }
          })()
        ]
      )
    );
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$UnscopedStyles = function(a) {
    return { $: 0, a };
  };
  var $elm$core$String$cons = _String_cons;
  var $robinheghan$murmur3$Murmur3$HashData = F4(
    function(shift, seed, hash, charsProcessed) {
      return { aZ: charsProcessed, a3: hash, e8: seed, a9: shift };
    }
  );
  var $robinheghan$murmur3$Murmur3$c1 = 3432918353;
  var $robinheghan$murmur3$Murmur3$c2 = 461845907;
  var $robinheghan$murmur3$Murmur3$multiplyBy = F2(
    function(b, a) {
      return (a & 65535) * b + (((a >>> 16) * b & 65535) << 16);
    }
  );
  var $robinheghan$murmur3$Murmur3$rotlBy = F2(
    function(b, a) {
      return a << b | a >>> 32 - b;
    }
  );
  var $robinheghan$murmur3$Murmur3$finalize = function(data) {
    var acc = !!data.a3 ? data.e8 ^ A2(
      $robinheghan$murmur3$Murmur3$multiplyBy,
      $robinheghan$murmur3$Murmur3$c2,
      A2(
        $robinheghan$murmur3$Murmur3$rotlBy,
        15,
        A2($robinheghan$murmur3$Murmur3$multiplyBy, $robinheghan$murmur3$Murmur3$c1, data.a3)
      )
    ) : data.e8;
    var h0 = acc ^ data.aZ;
    var h1 = A2($robinheghan$murmur3$Murmur3$multiplyBy, 2246822507, h0 ^ h0 >>> 16);
    var h2 = A2($robinheghan$murmur3$Murmur3$multiplyBy, 3266489909, h1 ^ h1 >>> 13);
    return (h2 ^ h2 >>> 16) >>> 0;
  };
  var $elm$core$String$foldl = _String_foldl;
  var $robinheghan$murmur3$Murmur3$mix = F2(
    function(h1, k1) {
      return A2(
        $robinheghan$murmur3$Murmur3$multiplyBy,
        5,
        A2(
          $robinheghan$murmur3$Murmur3$rotlBy,
          13,
          h1 ^ A2(
            $robinheghan$murmur3$Murmur3$multiplyBy,
            $robinheghan$murmur3$Murmur3$c2,
            A2(
              $robinheghan$murmur3$Murmur3$rotlBy,
              15,
              A2($robinheghan$murmur3$Murmur3$multiplyBy, $robinheghan$murmur3$Murmur3$c1, k1)
            )
          )
        )
      ) + 3864292196;
    }
  );
  var $robinheghan$murmur3$Murmur3$hashFold = F2(
    function(c, data) {
      var res = data.a3 | (255 & $elm$core$Char$toCode(c)) << data.a9;
      var _v0 = data.a9;
      if (_v0 === 24) {
        return {
          aZ: data.aZ + 1,
          a3: 0,
          e8: A2($robinheghan$murmur3$Murmur3$mix, data.e8, res),
          a9: 0
        };
      } else {
        return { aZ: data.aZ + 1, a3: res, e8: data.e8, a9: data.a9 + 8 };
      }
    }
  );
  var $robinheghan$murmur3$Murmur3$hashString = F2(
    function(seed, str) {
      return $robinheghan$murmur3$Murmur3$finalize(
        A3(
          $elm$core$String$foldl,
          $robinheghan$murmur3$Murmur3$hashFold,
          A4($robinheghan$murmur3$Murmur3$HashData, 0, seed, 0, 0),
          str
        )
      );
    }
  );
  var $rtfeldman$elm_css$Hash$initialSeed = 15739;
  var $elm$core$String$fromList = _String_fromList;
  var $elm$core$Basics$modBy = _Basics_modBy;
  var $rtfeldman$elm_hex$Hex$unsafeToDigit = function(num) {
    unsafeToDigit:
      while (true) {
        switch (num) {
          case 0:
            return "0";
          case 1:
            return "1";
          case 2:
            return "2";
          case 3:
            return "3";
          case 4:
            return "4";
          case 5:
            return "5";
          case 6:
            return "6";
          case 7:
            return "7";
          case 8:
            return "8";
          case 9:
            return "9";
          case 10:
            return "a";
          case 11:
            return "b";
          case 12:
            return "c";
          case 13:
            return "d";
          case 14:
            return "e";
          case 15:
            return "f";
          default:
            var $temp$num = num;
            num = $temp$num;
            continue unsafeToDigit;
        }
      }
  };
  var $rtfeldman$elm_hex$Hex$unsafePositiveToDigits = F2(
    function(digits, num) {
      unsafePositiveToDigits:
        while (true) {
          if (num < 16) {
            return A2(
              $elm$core$List$cons,
              $rtfeldman$elm_hex$Hex$unsafeToDigit(num),
              digits
            );
          } else {
            var $temp$digits = A2(
              $elm$core$List$cons,
              $rtfeldman$elm_hex$Hex$unsafeToDigit(
                A2($elm$core$Basics$modBy, 16, num)
              ),
              digits
            ), $temp$num = num / 16 | 0;
            digits = $temp$digits;
            num = $temp$num;
            continue unsafePositiveToDigits;
          }
        }
    }
  );
  var $rtfeldman$elm_hex$Hex$toString = function(num) {
    return $elm$core$String$fromList(
      num < 0 ? A2(
        $elm$core$List$cons,
        "-",
        A2($rtfeldman$elm_hex$Hex$unsafePositiveToDigits, _List_Nil, -num)
      ) : A2($rtfeldman$elm_hex$Hex$unsafePositiveToDigits, _List_Nil, num)
    );
  };
  var $rtfeldman$elm_css$Hash$fromString = function(str) {
    return A2(
      $elm$core$String$cons,
      "_",
      $rtfeldman$elm_hex$Hex$toString(
        A2($robinheghan$murmur3$Murmur3$hashString, $rtfeldman$elm_css$Hash$initialSeed, str)
      )
    );
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles = F2(
    function(_v0, styles) {
      var isCssStyles = _v0.b;
      var cssTemplate = _v0.c;
      if (isCssStyles) {
        var _v1 = A2($elm$core$Dict$get, cssTemplate, styles);
        if (!_v1.$) {
          return styles;
        } else {
          return A3(
            $elm$core$Dict$insert,
            cssTemplate,
            $rtfeldman$elm_css$Hash$fromString(cssTemplate),
            styles
          );
        }
      } else {
        return styles;
      }
    }
  );
  var $elm$virtual_dom$VirtualDom$property = F2(
    function(key, value) {
      return A2(
        _VirtualDom_property,
        _VirtualDom_noInnerHtmlOrFormAction(key),
        _VirtualDom_noJavaScriptOrHtmlJson(value)
      );
    }
  );
  var $elm$json$Json$Encode$string = _Json_wrap;
  var $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute = F2(
    function(styles, _v0) {
      var val = _v0.a;
      var isCssStyles = _v0.b;
      var cssTemplate = _v0.c;
      if (isCssStyles) {
        var _v1 = A2($elm$core$Dict$get, cssTemplate, styles);
        if (!_v1.$) {
          var classname = _v1.a;
          return A2(
            $elm$virtual_dom$VirtualDom$property,
            "className",
            $elm$json$Json$Encode$string(classname)
          );
        } else {
          return A2(
            $elm$virtual_dom$VirtualDom$property,
            "className",
            $elm$json$Json$Encode$string("_unstyled")
          );
        }
      } else {
        return val;
      }
    }
  );
  var $elm$virtual_dom$VirtualDom$attribute = F2(
    function(key, value) {
      return A2(
        _VirtualDom_attribute,
        _VirtualDom_noOnOrFormAction(key),
        _VirtualDom_noJavaScriptOrHtmlUri(value)
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttributeNS = F2(
    function(styles, _v0) {
      var val = _v0.a;
      var isCssStyles = _v0.b;
      var cssTemplate = _v0.c;
      if (isCssStyles) {
        var _v1 = A2($elm$core$Dict$get, cssTemplate, styles);
        if (!_v1.$) {
          var classname = _v1.a;
          return A2($elm$virtual_dom$VirtualDom$attribute, "class", classname);
        } else {
          return A2($elm$virtual_dom$VirtualDom$attribute, "class", "_unstyled");
        }
      } else {
        return val;
      }
    }
  );
  var $elm$virtual_dom$VirtualDom$keyedNode = function(tag) {
    return _VirtualDom_keyedNode(
      _VirtualDom_noScript(tag)
    );
  };
  var $elm$virtual_dom$VirtualDom$keyedNodeNS = F2(
    function(namespace, tag) {
      return A2(
        _VirtualDom_keyedNodeNS,
        namespace,
        _VirtualDom_noScript(tag)
      );
    }
  );
  var $elm$virtual_dom$VirtualDom$node = function(tag) {
    return _VirtualDom_node(
      _VirtualDom_noScript(tag)
    );
  };
  var $elm$virtual_dom$VirtualDom$nodeNS = F2(
    function(namespace, tag) {
      return A2(
        _VirtualDom_nodeNS,
        namespace,
        _VirtualDom_noScript(tag)
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$accumulateKeyedStyledHtml = F2(
    function(_v6, _v7) {
      var key = _v6.a;
      var html = _v6.b;
      var pairs = _v7.a;
      var styles = _v7.b;
      switch (html.$) {
        case 4:
          var vdom = html.a;
          return _Utils_Tuple2(
            A2(
              $elm$core$List$cons,
              _Utils_Tuple2(key, vdom),
              pairs
            ),
            styles
          );
        case 0:
          var elemType = html.a;
          var properties = html.b;
          var children = html.c;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v9 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v9.a;
          var finalStyles = _v9.b;
          var vdom = A3(
            $elm$virtual_dom$VirtualDom$node,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2(
              $elm$core$List$cons,
              _Utils_Tuple2(key, vdom),
              pairs
            ),
            finalStyles
          );
        case 1:
          var ns = html.a;
          var elemType = html.b;
          var properties = html.c;
          var children = html.d;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v10 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v10.a;
          var finalStyles = _v10.b;
          var vdom = A4(
            $elm$virtual_dom$VirtualDom$nodeNS,
            ns,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2(
              $elm$core$List$cons,
              _Utils_Tuple2(key, vdom),
              pairs
            ),
            finalStyles
          );
        case 2:
          var elemType = html.a;
          var properties = html.b;
          var children = html.c;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v11 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateKeyedStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v11.a;
          var finalStyles = _v11.b;
          var vdom = A3(
            $elm$virtual_dom$VirtualDom$keyedNode,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2(
              $elm$core$List$cons,
              _Utils_Tuple2(key, vdom),
              pairs
            ),
            finalStyles
          );
        default:
          var ns = html.a;
          var elemType = html.b;
          var properties = html.c;
          var children = html.d;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v12 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateKeyedStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v12.a;
          var finalStyles = _v12.b;
          var vdom = A4(
            $elm$virtual_dom$VirtualDom$keyedNodeNS,
            ns,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2(
              $elm$core$List$cons,
              _Utils_Tuple2(key, vdom),
              pairs
            ),
            finalStyles
          );
      }
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyledHtml = F2(
    function(html, _v0) {
      var nodes = _v0.a;
      var styles = _v0.b;
      switch (html.$) {
        case 4:
          var vdomNode = html.a;
          return _Utils_Tuple2(
            A2($elm$core$List$cons, vdomNode, nodes),
            styles
          );
        case 0:
          var elemType = html.a;
          var properties = html.b;
          var children = html.c;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v2 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v2.a;
          var finalStyles = _v2.b;
          var vdomNode = A3(
            $elm$virtual_dom$VirtualDom$node,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2($elm$core$List$cons, vdomNode, nodes),
            finalStyles
          );
        case 1:
          var ns = html.a;
          var elemType = html.b;
          var properties = html.c;
          var children = html.d;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v3 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v3.a;
          var finalStyles = _v3.b;
          var vdomNode = A4(
            $elm$virtual_dom$VirtualDom$nodeNS,
            ns,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttributeNS(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2($elm$core$List$cons, vdomNode, nodes),
            finalStyles
          );
        case 2:
          var elemType = html.a;
          var properties = html.b;
          var children = html.c;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v4 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateKeyedStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v4.a;
          var finalStyles = _v4.b;
          var vdomNode = A3(
            $elm$virtual_dom$VirtualDom$keyedNode,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2($elm$core$List$cons, vdomNode, nodes),
            finalStyles
          );
        default:
          var ns = html.a;
          var elemType = html.b;
          var properties = html.c;
          var children = html.d;
          var combinedStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, styles, properties);
          var _v5 = A3(
            $elm$core$List$foldl,
            $rtfeldman$elm_css$VirtualDom$Styled$accumulateKeyedStyledHtml,
            _Utils_Tuple2(_List_Nil, combinedStyles),
            children
          );
          var childNodes = _v5.a;
          var finalStyles = _v5.b;
          var vdomNode = A4(
            $elm$virtual_dom$VirtualDom$keyedNodeNS,
            ns,
            elemType,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttributeNS(finalStyles),
              properties
            ),
            $elm$core$List$reverse(childNodes)
          );
          return _Utils_Tuple2(
            A2($elm$core$List$cons, vdomNode, nodes),
            finalStyles
          );
      }
    }
  );
  var $elm$virtual_dom$VirtualDom$text = _VirtualDom_text;
  var $rtfeldman$elm_css$VirtualDom$Styled$classnameStandin = "\x07";
  var $elm$core$String$replace = F3(
    function(before, after, string) {
      return A2(
        $elm$core$String$join,
        after,
        A2($elm$core$String$split, before, string)
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$styleToDeclaration = F3(
    function(template, classname, declaration) {
      return declaration + ("\n" + A3($elm$core$String$replace, $rtfeldman$elm_css$VirtualDom$Styled$classnameStandin, classname, template));
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$toDeclaration = function(dict) {
    return A3($elm$core$Dict$foldl, $rtfeldman$elm_css$VirtualDom$Styled$styleToDeclaration, "", dict);
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$toScopedDeclaration = F2(
    function(scopingPrefix, dict) {
      return A3(
        $elm$core$Dict$foldl,
        F3(
          function(template, classname, declaration) {
            return declaration + ("\n" + A3($elm$core$String$replace, "." + $rtfeldman$elm_css$VirtualDom$Styled$classnameStandin, "#" + (scopingPrefix + ("." + classname)), template));
          }
        ),
        "",
        dict
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$toStyleNode = F2(
    function(maybeNonce, accumulatedStyles) {
      var cssText = (function() {
        if (!accumulatedStyles.$) {
          var allStyles = accumulatedStyles.a;
          return $rtfeldman$elm_css$VirtualDom$Styled$toDeclaration(allStyles);
        } else {
          var scope = accumulatedStyles.a;
          var rootStyles = accumulatedStyles.b;
          var descendantStyles = accumulatedStyles.c;
          return A2($rtfeldman$elm_css$VirtualDom$Styled$toScopedDeclaration, scope, rootStyles) + ("\n" + A2($rtfeldman$elm_css$VirtualDom$Styled$toScopedDeclaration, scope + " ", descendantStyles));
        }
      })();
      return A3(
        $elm$virtual_dom$VirtualDom$node,
        "span",
        _List_fromArray(
          [
            A2($elm$virtual_dom$VirtualDom$attribute, "style", "display: none;"),
            A2($elm$virtual_dom$VirtualDom$attribute, "class", "elm-css-style-wrapper")
          ]
        ),
        _List_fromArray(
          [
            A3(
              $elm$virtual_dom$VirtualDom$node,
              "style",
              (function() {
                if (!maybeNonce.$) {
                  var nonce = maybeNonce.a;
                  return _List_fromArray(
                    [
                      A2($elm$virtual_dom$VirtualDom$attribute, "nonce", nonce)
                    ]
                  );
                } else {
                  return _List_Nil;
                }
              })(),
              $elm$core$List$singleton(
                $elm$virtual_dom$VirtualDom$text(cssText)
              )
            )
          ]
        )
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$unstyle = F4(
    function(maybeNonce, elemType, properties, children) {
      var initialStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, $elm$core$Dict$empty, properties);
      var _v0 = A3(
        $elm$core$List$foldl,
        $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyledHtml,
        _Utils_Tuple2(_List_Nil, initialStyles),
        children
      );
      var childNodes = _v0.a;
      var styles = _v0.b;
      var styleNode = A2(
        $rtfeldman$elm_css$VirtualDom$Styled$toStyleNode,
        maybeNonce,
        $rtfeldman$elm_css$VirtualDom$Styled$UnscopedStyles(styles)
      );
      var unstyledProperties = A2(
        $elm$core$List$map,
        $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(styles),
        properties
      );
      return A3(
        $elm$virtual_dom$VirtualDom$node,
        elemType,
        unstyledProperties,
        A2(
          $elm$core$List$cons,
          styleNode,
          $elm$core$List$reverse(childNodes)
        )
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$containsKey = F2(
    function(key, pairs) {
      containsKey:
        while (true) {
          if (!pairs.b) {
            return false;
          } else {
            var _v1 = pairs.a;
            var str = _v1.a;
            var rest = pairs.b;
            if (_Utils_eq(key, str)) {
              return true;
            } else {
              var $temp$key = key, $temp$pairs = rest;
              key = $temp$key;
              pairs = $temp$pairs;
              continue containsKey;
            }
          }
        }
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$getUnusedKey = F2(
    function(_default, pairs) {
      getUnusedKey:
        while (true) {
          if (!pairs.b) {
            return _default;
          } else {
            var _v1 = pairs.a;
            var firstKey = _v1.a;
            var rest = pairs.b;
            var newKey = "_" + firstKey;
            if (A2($rtfeldman$elm_css$VirtualDom$Styled$containsKey, newKey, rest)) {
              var $temp$default = newKey, $temp$pairs = rest;
              _default = $temp$default;
              pairs = $temp$pairs;
              continue getUnusedKey;
            } else {
              return newKey;
            }
          }
        }
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$toKeyedStyleNode = F3(
    function(maybeNonce, accumulatedStyles, keyedChildNodes) {
      var styleNodeKey = A2($rtfeldman$elm_css$VirtualDom$Styled$getUnusedKey, "_", keyedChildNodes);
      var finalNode = A2($rtfeldman$elm_css$VirtualDom$Styled$toStyleNode, maybeNonce, accumulatedStyles);
      return _Utils_Tuple2(styleNodeKey, finalNode);
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$unstyleKeyed = F4(
    function(maybeNonce, elemType, properties, keyedChildren) {
      var initialStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, $elm$core$Dict$empty, properties);
      var _v0 = A3(
        $elm$core$List$foldl,
        $rtfeldman$elm_css$VirtualDom$Styled$accumulateKeyedStyledHtml,
        _Utils_Tuple2(_List_Nil, initialStyles),
        keyedChildren
      );
      var keyedChildNodes = _v0.a;
      var styles = _v0.b;
      var keyedStyleNode = A3(
        $rtfeldman$elm_css$VirtualDom$Styled$toKeyedStyleNode,
        maybeNonce,
        $rtfeldman$elm_css$VirtualDom$Styled$UnscopedStyles(styles),
        keyedChildNodes
      );
      var unstyledProperties = A2(
        $elm$core$List$map,
        $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttribute(styles),
        properties
      );
      return A3(
        $elm$virtual_dom$VirtualDom$keyedNode,
        elemType,
        unstyledProperties,
        A2(
          $elm$core$List$cons,
          keyedStyleNode,
          $elm$core$List$reverse(keyedChildNodes)
        )
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$unstyleKeyedNS = F5(
    function(maybeNonce, ns, elemType, properties, keyedChildren) {
      var initialStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, $elm$core$Dict$empty, properties);
      var _v0 = A3(
        $elm$core$List$foldl,
        $rtfeldman$elm_css$VirtualDom$Styled$accumulateKeyedStyledHtml,
        _Utils_Tuple2(_List_Nil, initialStyles),
        keyedChildren
      );
      var keyedChildNodes = _v0.a;
      var styles = _v0.b;
      var keyedStyleNode = A3(
        $rtfeldman$elm_css$VirtualDom$Styled$toKeyedStyleNode,
        maybeNonce,
        $rtfeldman$elm_css$VirtualDom$Styled$UnscopedStyles(styles),
        keyedChildNodes
      );
      var unstyledProperties = A2(
        $elm$core$List$map,
        $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttributeNS(styles),
        properties
      );
      return A4(
        $elm$virtual_dom$VirtualDom$keyedNodeNS,
        ns,
        elemType,
        unstyledProperties,
        A2(
          $elm$core$List$cons,
          keyedStyleNode,
          $elm$core$List$reverse(keyedChildNodes)
        )
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$unstyleNS = F5(
    function(maybeNonce, ns, elemType, properties, children) {
      var initialStyles = A3($elm$core$List$foldl, $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyles, $elm$core$Dict$empty, properties);
      var _v0 = A3(
        $elm$core$List$foldl,
        $rtfeldman$elm_css$VirtualDom$Styled$accumulateStyledHtml,
        _Utils_Tuple2(_List_Nil, initialStyles),
        children
      );
      var childNodes = _v0.a;
      var styles = _v0.b;
      var styleNode = A2(
        $rtfeldman$elm_css$VirtualDom$Styled$toStyleNode,
        maybeNonce,
        $rtfeldman$elm_css$VirtualDom$Styled$UnscopedStyles(styles)
      );
      var unstyledProperties = A2(
        $elm$core$List$map,
        $rtfeldman$elm_css$VirtualDom$Styled$extractUnstyledAttributeNS(styles),
        properties
      );
      return A4(
        $elm$virtual_dom$VirtualDom$nodeNS,
        ns,
        elemType,
        unstyledProperties,
        A2(
          $elm$core$List$cons,
          styleNode,
          $elm$core$List$reverse(childNodes)
        )
      );
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$toUnstyled = function(vdom) {
    switch (vdom.$) {
      case 4:
        var plainNode = vdom.a;
        return plainNode;
      case 0:
        var elemType = vdom.a;
        var properties = vdom.b;
        var children = vdom.c;
        return A4($rtfeldman$elm_css$VirtualDom$Styled$unstyle, $elm$core$Maybe$Nothing, elemType, properties, children);
      case 1:
        var ns = vdom.a;
        var elemType = vdom.b;
        var properties = vdom.c;
        var children = vdom.d;
        return A5($rtfeldman$elm_css$VirtualDom$Styled$unstyleNS, $elm$core$Maybe$Nothing, ns, elemType, properties, children);
      case 2:
        var elemType = vdom.a;
        var properties = vdom.b;
        var children = vdom.c;
        return A4($rtfeldman$elm_css$VirtualDom$Styled$unstyleKeyed, $elm$core$Maybe$Nothing, elemType, properties, children);
      default:
        var ns = vdom.a;
        var elemType = vdom.b;
        var properties = vdom.c;
        var children = vdom.d;
        return A5($rtfeldman$elm_css$VirtualDom$Styled$unstyleKeyedNS, $elm$core$Maybe$Nothing, ns, elemType, properties, children);
    }
  };
  var $rtfeldman$elm_css$Html$Styled$toUnstyled = $rtfeldman$elm_css$VirtualDom$Styled$toUnstyled;
  var $author$project$Model$Failed = function(a) {
    return { $: 3, a };
  };
  var $author$project$Model$Loading = { $: 1 };
  var $author$project$Model$ResourceFailed = function(a) {
    return { $: 4, a };
  };
  var $author$project$Model$ResourceLoadedCollection = function(a) {
    return { $: 3, a };
  };
  var $author$project$Model$ResourceLoadedManifest = function(a) {
    return { $: 2, a };
  };
  var $author$project$Model$ResourceLoading = { $: 1 };
  var $author$project$Msg$ServerRespondedWithCollectionItem = F2(
    function(a, b) {
      return { $: 4, a, b };
    }
  );
  var $author$project$Msg$ServerRespondedWithManifestFromCollection = function(a) {
    return { $: 6, a };
  };
  var $author$project$Filters$applyFilterToggle = F3(
    function(toggle, enabled, filters) {
      switch (toggle) {
        case 0:
          return _Utils_update(
            filters,
            { c_: enabled }
          );
        case 1:
          return _Utils_update(
            filters,
            { c4: enabled }
          );
        case 2:
          return _Utils_update(
            filters,
            { c5: enabled }
          );
        case 3:
          return _Utils_update(
            filters,
            { c6: enabled }
          );
        case 4:
          return _Utils_update(
            filters,
            { c7: enabled }
          );
        case 5:
          return _Utils_update(
            filters,
            { db: enabled }
          );
        case 6:
          return _Utils_update(
            filters,
            { c9: enabled }
          );
        case 7:
          return _Utils_update(
            filters,
            { da: enabled }
          );
        case 8:
          return _Utils_update(
            filters,
            { dd: enabled }
          );
        case 9:
          return _Utils_update(
            filters,
            { de: enabled }
          );
        case 10:
          return _Utils_update(
            filters,
            { di: enabled }
          );
        case 11:
          return _Utils_update(
            filters,
            { dl: enabled }
          );
        case 12:
          return _Utils_update(
            filters,
            { dm: enabled }
          );
        case 13:
          return _Utils_update(
            filters,
            { dn: enabled }
          );
        case 14:
          return _Utils_update(
            filters,
            { $7: enabled }
          );
        case 15:
          return _Utils_update(
            filters,
            { dt: enabled }
          );
        case 16:
          return _Utils_update(
            filters,
            { dw: enabled }
          );
        case 17:
          return _Utils_update(
            filters,
            { dB: enabled }
          );
        case 18:
          return _Utils_update(
            filters,
            { dE: enabled }
          );
        case 19:
          return _Utils_update(
            filters,
            { dG: enabled }
          );
        case 20:
          return _Utils_update(
            filters,
            { dP: enabled }
          );
        case 21:
          return _Utils_update(
            filters,
            { dQ: enabled }
          );
        default:
          return _Utils_update(
            filters,
            { dR: enabled }
          );
      }
    }
  );
  var $elm$core$Basics$clamp = F3(
    function(low, high, number) {
      return _Utils_cmp(number, low) < 0 ? low : _Utils_cmp(number, high) > 0 ? high : number;
    }
  );
  var $author$project$Filters$floatFilterConfig = function(value) {
    switch (value) {
      case 0:
        return {
          f: function($) {
            return $.b_;
          },
          l: 1,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b_: v }
              );
            }
          )
        };
      case 1:
        return {
          f: function($) {
            return $.b4;
          },
          l: 4,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b4: v }
              );
            }
          )
        };
      case 2:
        return {
          f: function($) {
            return $.ca;
          },
          l: 4,
          m: 0.1,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { ca: v }
              );
            }
          )
        };
      case 3:
        return {
          f: function($) {
            return $.cn;
          },
          l: 2,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cn: v }
              );
            }
          )
        };
      case 4:
        return {
          f: function($) {
            return $.cw;
          },
          l: 2,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cw: v }
              );
            }
          )
        };
      case 5:
        return {
          f: function($) {
            return $.cx;
          },
          l: 2,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cx: v }
              );
            }
          )
        };
      case 6:
        return {
          f: function($) {
            return $.cz;
          },
          l: 2,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cz: v }
              );
            }
          )
        };
      default:
        return {
          f: function($) {
            return $.cS;
          },
          l: 3,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cS: v }
              );
            }
          )
        };
    }
  };
  var $author$project$Filters$applyFloatFilter = F3(
    function(filterValue, raw, filters) {
      var parsed = $elm$core$String$toFloat(raw);
      var config = $author$project$Filters$floatFilterConfig(filterValue);
      var nextValue = (function() {
        if (!parsed.$) {
          var v = parsed.a;
          return A3($elm$core$Basics$clamp, config.m, config.l, v);
        } else {
          return config.f(filters);
        }
      })();
      return A2(config.g, nextValue, filters);
    }
  );
  var $author$project$Filters$ensureOdd = function(v) {
    return !A2($elm$core$Basics$modBy, 2, v) ? v + 1 : v;
  };
  var $author$project$Filters$validateMorphKernel = function(v) {
    return v === 3 || (v === 5 || v === 7) ? v : 3;
  };
  var $author$project$Filters$intFilterConfig = function(value) {
    switch (value) {
      case 0:
        return {
          f: function($) {
            return $.bR;
          },
          l: 50,
          m: -50,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { bR: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 1:
        return {
          f: function($) {
            return $.bS;
          },
          l: 51,
          m: 3,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { bS: v }
              );
            }
          ),
          n: $elm$core$Maybe$Just($author$project$Filters$ensureOdd)
        };
      case 2:
        return {
          f: function($) {
            return $.bW;
          },
          l: 255,
          m: -255,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { bW: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 3:
        return {
          f: function($) {
            return $.bX;
          },
          l: 100,
          m: -100,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { bX: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 4:
        return {
          f: function($) {
            return $.bY;
          },
          l: 100,
          m: -100,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { bY: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 5:
        return {
          f: function($) {
            return $.bZ;
          },
          l: 100,
          m: -100,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { bZ: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 6:
        return {
          f: function($) {
            return $.b2;
          },
          l: 255,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b2: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 7:
        return {
          f: function($) {
            return $.b1;
          },
          l: 255,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b1: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 8:
        return {
          f: function($) {
            return $.ce;
          },
          l: 100,
          m: -100,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { ce: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 9:
        return {
          f: function($) {
            return $.cl;
          },
          l: 7,
          m: 3,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cl: v }
              );
            }
          ),
          n: $elm$core$Maybe$Just($author$project$Filters$validateMorphKernel)
        };
      case 10:
        return {
          f: function($) {
            return $.cD;
          },
          l: 180,
          m: -180,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cD: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 11:
        return {
          f: function($) {
            return $.cH;
          },
          l: 100,
          m: -100,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cH: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      case 12:
        return {
          f: function($) {
            return $.cP;
          },
          l: 255,
          m: 0,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cP: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
      default:
        return {
          f: function($) {
            return $.cU;
          },
          l: 100,
          m: -100,
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cU: v }
              );
            }
          ),
          n: $elm$core$Maybe$Nothing
        };
    }
  };
  var $author$project$Filters$applyIntFilter = F3(
    function(filterValue, raw, filters) {
      var parsed = $elm$core$String$toInt(raw);
      var config = $author$project$Filters$intFilterConfig(filterValue);
      var nextValue = (function() {
        if (!parsed.$) {
          var v = parsed.a;
          var clamped = A3($elm$core$Basics$clamp, config.m, config.l, v);
          var _v1 = config.n;
          if (!_v1.$) {
            var validator = _v1.a;
            return validator(clamped);
          } else {
            return clamped;
          }
        } else {
          return config.f(filters);
        }
      })();
      return A2(config.g, nextValue, filters);
    }
  );
  var $elm$core$Basics$always = F2(
    function(a, _v0) {
      return a;
    }
  );
  var $author$project$Filters$stringFilterConfig = function(value) {
    switch (value) {
      case 0:
        return {
          f: function($) {
            return $.b3;
          },
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b3: v }
              );
            }
          ),
          n: function(v) {
            return A2(
              $elm$core$List$member,
              v,
              _List_fromArray(
                ["gray", "hot", "cool"]
              )
            );
          }
        };
      case 1:
        return {
          f: function($) {
            return $.b$;
          },
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b$: v }
              );
            }
          ),
          n: $elm$core$Basics$always(true)
        };
      case 2:
        return {
          f: function($) {
            return $.b0;
          },
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b0: v }
              );
            }
          ),
          n: $elm$core$Basics$always(true)
        };
      case 3:
        return {
          f: function($) {
            return $.b5;
          },
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { b5: v }
              );
            }
          ),
          n: function(v) {
            return A2(
              $elm$core$List$member,
              v,
              _List_fromArray(
                ["sharpen", "blur", "edge", "emboss"]
              )
            );
          }
        };
      case 4:
        return {
          f: function($) {
            return $.cm;
          },
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cm: v }
              );
            }
          ),
          n: function(v) {
            return v === "erode" || v === "dilate";
          }
        };
      case 5:
        return {
          f: function($) {
            return $.cv;
          },
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cv: v }
              );
            }
          ),
          n: function(v) {
            return A2(
              $elm$core$List$member,
              v,
              _List_fromArray(
                ["pca-rgb", "pca1", "pca2", "pca3"]
              )
            );
          }
        };
      default:
        return {
          f: function($) {
            return $.cy;
          },
          g: F2(
            function(v, f) {
              return _Utils_update(
                f,
                { cy: v }
              );
            }
          ),
          n: function(v) {
            return A2(
              $elm$core$List$member,
              v,
              _List_fromArray(
                ["rg", "gb", "rb", "luma", "cmy", "heat"]
              )
            );
          }
        };
    }
  };
  var $author$project$Filters$applyStringFilter = F3(
    function(filterValue, raw, filters) {
      var config = $author$project$Filters$stringFilterConfig(filterValue);
      var nextValue = config.n(raw) ? raw : config.f(filters);
      return A2(config.g, nextValue, filters);
    }
  );
  var $author$project$Main$ensureSidebarVisible = function(state) {
    if (!state) {
      return 1;
    } else {
      return state;
    }
  };
  var $author$project$Main$findCollectionById = F2(
    function(collectionId, collection) {
      var loop = F2(
        function(state, stack) {
          loop:
            while (true) {
              if (_Utils_eq(state.w.f2, collectionId)) {
                return $elm$core$Maybe$Just(state.w);
              } else {
                var _v0 = state.P;
                if (!_v0.b) {
                  if (!stack.b) {
                    return $elm$core$Maybe$Nothing;
                  } else {
                    var frame = stack.a;
                    var rest = stack.b;
                    var $temp$state = frame, $temp$stack = rest;
                    state = $temp$state;
                    stack = $temp$stack;
                    continue loop;
                  }
                } else {
                  var item = _v0.a;
                  var rest = _v0.b;
                  if (!item.$) {
                    var nested = item.a;
                    var $temp$state = { w: nested, P: nested.eE }, $temp$stack = A2(
                      $elm$core$List$cons,
                      { w: state.w, P: rest },
                      stack
                    );
                    state = $temp$state;
                    stack = $temp$stack;
                    continue loop;
                  } else {
                    var $temp$state = _Utils_update(
                      state,
                      { P: rest }
                    ), $temp$stack = stack;
                    state = $temp$state;
                    stack = $temp$stack;
                    continue loop;
                  }
                }
              }
            }
        }
      );
      return A2(
        loop,
        { w: collection, P: collection.eE },
        _List_Nil
      );
    }
  );
  var $author$project$Model$Loaded = function(a) {
    return { $: 2, a };
  };
  var $author$project$Main$rangeIndexMapForRange = F2(
    function(canvasIndex, range) {
      var _v4 = A2($author$project$Main$rangeItemsIndexMap, canvasIndex, range.eE);
      var firstIndex = _v4.a;
      var childMap = _v4.b;
      return A3($elm$core$Dict$insert, range.f2, firstIndex, childMap);
    }
  );
  var $author$project$Main$rangeItemsIndexMap = F2(
    function(canvasIndex, items) {
      return A3(
        $elm$core$List$foldl,
        F2(
          function(item, _v0) {
            var maybeFirst = _v0.a;
            var acc = _v0.b;
            if (!item.$) {
              var canvasId = item.a;
              var nextFirst = (function() {
                if (!maybeFirst.$) {
                  return maybeFirst;
                } else {
                  return A2($elm$core$Dict$get, canvasId, canvasIndex);
                }
              })();
              return _Utils_Tuple2(nextFirst, acc);
            } else {
              var range = item.a;
              var rangeMap = A2($author$project$Main$rangeIndexMapForRange, canvasIndex, range);
              var nextFirst = (function() {
                if (!maybeFirst.$) {
                  return maybeFirst;
                } else {
                  return A2(
                    $elm$core$Maybe$withDefault,
                    $elm$core$Maybe$Nothing,
                    A2($elm$core$Dict$get, range.f2, rangeMap)
                  );
                }
              })();
              return _Utils_Tuple2(
                nextFirst,
                A2($elm$core$Dict$union, rangeMap, acc)
              );
            }
          }
        ),
        _Utils_Tuple2($elm$core$Maybe$Nothing, $elm$core$Dict$empty),
        items
      );
    }
  );
  var $author$project$Main$buildRangeIndexMap = F2(
    function(canvasIndex, ranges) {
      return A3(
        $elm$core$List$foldl,
        F2(
          function(range, acc) {
            return A2(
              $elm$core$Dict$union,
              A2($author$project$Main$rangeIndexMapForRange, canvasIndex, range),
              acc
            );
          }
        ),
        $elm$core$Dict$empty,
        ranges
      );
    }
  );
  var $author$project$IIIF$Manifest$isPagedLayout = function(layout) {
    if (!layout.$) {
      var hint = layout.a;
      if (!hint) {
        return true;
      } else {
        return false;
      }
    } else {
      var behaviour = layout.a;
      return A2($elm$core$List$member, 7, behaviour);
    }
  };
  var $elm$json$Json$Encode$object = function(pairs) {
    return _Json_wrap(
      A3(
        $elm$core$List$foldl,
        F2(
          function(_v0, obj) {
            var k = _v0.a;
            var v = _v0.b;
            return A3(_Json_addField, k, v, obj);
          }
        ),
        _Json_emptyObject(0),
        pairs
      )
    );
  };
  var $author$project$Main$layoutConfigUpdated = _Platform_outgoingPort(
    "layoutConfigUpdated",
    function($) {
      return $elm$json$Json$Encode$object(
        _List_fromArray(
          [
            _Utils_Tuple2(
              "direction",
              $elm$json$Json$Encode$string($.eb)
            ),
            _Utils_Tuple2(
              "mode",
              $elm$json$Json$Encode$string($.eK)
            )
          ]
        )
      );
    }
  );
  var $author$project$Main$layoutModeToString = F2(
    function(viewMode, shiftByOne) {
      if (!viewMode) {
        return "single";
      } else {
        return shiftByOne ? "spread-shift" : "spread";
      }
    }
  );
  var $author$project$IIIF$Manifest$canvasAspect = function(canvas) {
    var _v0 = _Utils_Tuple2(canvas.cW, canvas.cc);
    if (!_v0.a.$ && !_v0.b.$) {
      var w = _v0.a.a;
      var h = _v0.b.a;
      return w > 0 ? h / w : 1;
    } else {
      return 1;
    }
  };
  var $author$project$IIIF$Utilities$find = F2(
    function(predicate, items) {
      find:
        while (true) {
          if (!items.b) {
            return $elm$core$Maybe$Nothing;
          } else {
            var x = items.a;
            var rest = items.b;
            if (predicate(x)) {
              return $elm$core$Maybe$Just(x);
            } else {
              var $temp$predicate = predicate, $temp$items = rest;
              predicate = $temp$predicate;
              items = $temp$items;
              continue find;
            }
          }
        }
    }
  );
  var $author$project$IIIF$Language$extractTextFromLanguageMap = F2(
    function(lang, langMap) {
      return A2(
        $elm$core$Maybe$withDefault,
        _List_fromArray(
          ["[No language value found]"]
        ),
        A2(
          $elm$core$Maybe$map,
          function(_v8) {
            var v = _v8.b;
            return v;
          },
          A2(
            $author$project$IIIF$Utilities$oneOfMaybes,
            _List_fromArray(
              [
                function(_v0) {
                  return A2(
                    $author$project$IIIF$Utilities$find,
                    function(_v1) {
                      var l = _v1.a;
                      return _Utils_eq(l, lang);
                    },
                    langMap
                  );
                },
                function(_v2) {
                  return A2(
                    $author$project$IIIF$Utilities$find,
                    function(_v3) {
                      var l = _v3.a;
                      return l === 7;
                    },
                    langMap
                  );
                },
                function(_v4) {
                  return A2(
                    $author$project$IIIF$Utilities$find,
                    function(_v5) {
                      var l = _v5.a;
                      return l === 8;
                    },
                    langMap
                  );
                },
                function(_v6) {
                  return A2(
                    $author$project$IIIF$Utilities$find,
                    function(_v7) {
                      var l = _v7.a;
                      return !l;
                    },
                    langMap
                  );
                }
              ]
            ),
            langMap
          )
        )
      );
    }
  );
  var $author$project$IIIF$Language$extractLabelFromLanguageMap = F2(
    function(lang, langMap) {
      return A2(
        $elm$core$String$join,
        "; ",
        A2($author$project$IIIF$Language$extractTextFromLanguageMap, lang, langMap)
      );
    }
  );
  var $author$project$IIIF$Manifest$canvasLabel = function(canvas) {
    var _v0 = canvas.f8;
    if (!_v0.$) {
      var langMap = _v0.a;
      return A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 8, langMap);
    } else {
      return "Untitled";
    }
  };
  var $author$project$IIIF$Image$createIiifFormatComponent = function(fmt) {
    switch (fmt) {
      case 0:
        return "jpg";
      case 1:
        return "tif";
      case 2:
        return "png";
      case 3:
        return "jp2";
      case 4:
        return "gif";
      case 5:
        return "pdf";
      default:
        return "webp";
    }
  };
  var $author$project$IIIF$Image$createIiifQualityComponent = function(qual) {
    switch (qual) {
      case 0:
        return "color";
      case 1:
        return "gray";
      case 2:
        return "bitonal";
      case 3:
        return "default";
      default:
        return "native";
    }
  };
  var $elm$core$String$fromFloat = _String_fromNumber;
  var $author$project$IIIF$Image$createIiifRegionComponent = function(region) {
    switch (region.$) {
      case 0:
        return "full";
      case 1:
        return "square";
      case 2:
        var x = region.a.cX;
        var y = region.a.cY;
        var w = region.a.cV;
        var h = region.a.cb;
        return A2(
          $elm$core$String$join,
          ",",
          A2(
            $elm$core$List$map,
            $elm$core$String$fromInt,
            _List_fromArray(
              [x, y, w, h]
            )
          )
        );
      default:
        var x = region.a.cX;
        var y = region.a.cY;
        var w = region.a.cV;
        var h = region.a.cb;
        return A2(
          $elm$core$String$join,
          ",",
          A2(
            $elm$core$List$map,
            $elm$core$String$fromFloat,
            _List_fromArray(
              [x, y, w, h]
            )
          )
        );
    }
  };
  var $author$project$IIIF$Image$createIiifRotationComponent = function(rot) {
    if (!rot.$) {
      var f = rot.a;
      return $elm$core$String$fromFloat(f);
    } else {
      var f = rot.a;
      return "!" + $elm$core$String$fromFloat(f);
    }
  };
  var $author$project$IIIF$Image$createIiifSizeComponent = function(size) {
    switch (size.$) {
      case 0:
        return "max";
      case 1:
        return "^max";
      case 2:
        var w = size.a;
        return $elm$core$String$fromInt(w) + ",";
      case 3:
        var w = size.a;
        return "^" + ($elm$core$String$fromInt(w) + ",");
      case 4:
        var h = size.a;
        return "," + $elm$core$String$fromInt(h);
      case 5:
        var h = size.a;
        return "^," + $elm$core$String$fromInt(h);
      case 6:
        var p = size.a;
        return "pct:" + $elm$core$String$fromFloat(p);
      case 7:
        var p = size.a;
        return "^pct:" + $elm$core$String$fromFloat(p);
      case 8:
        var _v1 = size.a;
        var w = _v1.a;
        var h = _v1.b;
        return $elm$core$String$fromInt(w) + ("," + $elm$core$String$fromInt(h));
      case 9:
        var _v2 = size.a;
        var w = _v2.a;
        var h = _v2.b;
        return "^" + ($elm$core$String$fromInt(w) + ("," + $elm$core$String$fromInt(h)));
      case 10:
        var _v3 = size.a;
        var w = _v3.a;
        var h = _v3.b;
        return "!" + ($elm$core$String$fromInt(w) + ("," + $elm$core$String$fromInt(h)));
      default:
        var _v4 = size.a;
        var w = _v4.a;
        var h = _v4.b;
        return "^!" + ($elm$core$String$fromInt(w) + ("," + $elm$core$String$fromInt(h)));
    }
  };
  var $author$project$IIIF$Image$createIiifImageUri = function(params) {
    return A2(
      $elm$core$String$join,
      "/",
      _List_fromArray(
        [
          _Utils_ap(params.ad, params.ap),
          $author$project$IIIF$Image$createIiifRegionComponent(params.cA),
          $author$project$IIIF$Image$createIiifSizeComponent(params.cK),
          $author$project$IIIF$Image$createIiifRotationComponent(params.cD),
          $author$project$IIIF$Image$createIiifQualityComponent(params.dF) + ("." + $author$project$IIIF$Image$createIiifFormatComponent(params.dj))
        ]
      )
    );
  };
  var $author$project$IIIF$Image$createIiifInfoUri = function(params) {
    return params.ad + (params.ap + "/info.json");
  };
  var $author$project$IIIF$Image$createIiifImageAddress = function(iiifUri) {
    if (!iiifUri.$) {
      var params = iiifUri.a;
      return $author$project$IIIF$Image$createIiifInfoUri(params);
    } else {
      var params = iiifUri.a;
      return $author$project$IIIF$Image$createIiifImageUri(params);
    }
  };
  var $elm$core$List$head = function(list) {
    if (list.b) {
      var x = list.a;
      var xs = list.b;
      return $elm$core$Maybe$Just(x);
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $elm$core$Basics$not = _Basics_not;
  var $author$project$IIIF$Image$imageServerToImageRequest = function(_v0) {
    var host = _v0.ad;
    var prefix = _v0.ap;
    return {
      dj: 0,
      ad: host,
      ap: prefix,
      dF: 3,
      cA: $author$project$IIIF$Image$FullRegion,
      cD: $author$project$IIIF$Image$NormalRotation(0),
      cK: $author$project$IIIF$Image$MaxSize
    };
  };
  var $author$project$IIIF$Image$setImageUriSize = F2(
    function(size, uri) {
      var normParams = (function() {
        if (!uri.$) {
          var p = uri.a;
          return $author$project$IIIF$Image$imageServerToImageRequest(p);
        } else {
          var p = uri.a;
          return p;
        }
      })();
      return $author$project$IIIF$Image$ImageUri(
        _Utils_update(
          normParams,
          { cK: size }
        )
      );
    }
  );
  var $author$project$IIIF$Manifest$thumbnailUrlFromInfo = function(infoUrl) {
    var _v0 = $author$project$IIIF$Image$parseIiifImageAddress(infoUrl);
    if (!_v0.$) {
      var iiifUrl = _v0.a;
      return $author$project$IIIF$Image$createIiifImageAddress(
        A2(
          $author$project$IIIF$Image$setImageUriSize,
          $author$project$IIIF$Image$WidthOnlySize(180),
          iiifUrl
        )
      );
    } else {
      return infoUrl;
    }
  };
  var $author$project$Model$iiifImageToPageImage = F2(
    function(allImages, image) {
      var tileSource = $author$project$IIIF$Image$createIiifImageAddress(image.f2);
      var thumbUrl = $author$project$IIIF$Manifest$thumbnailUrlFromInfo(tileSource);
      var label = A2(
        $elm$core$Maybe$withDefault,
        "Image",
        A2(
          $elm$core$Maybe$map,
          $author$project$IIIF$Language$extractLabelFromLanguageMap(8),
          image.f8
        )
      );
      var isFirst = _Utils_eq(
        $elm$core$Maybe$Just(image),
        $elm$core$List$head(allImages)
      );
      var hasPrimary = A2(
        $elm$core$List$any,
        function(img) {
          return !img.ev;
        },
        allImages
      );
      var isPrimary = !image.ev || !hasPrimary && isFirst;
      return { dp: isPrimary, f8: label, fm: thumbUrl, cQ: tileSource };
    }
  );
  var $author$project$Model$canvasToPage = function(canvas) {
    var images = A2(
      $elm$core$List$map,
      $author$project$Model$iiifImageToPageImage(canvas.ew),
      canvas.ew
    );
    return $elm$core$List$isEmpty(images) ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just(
      {
        bU: $author$project$IIIF$Manifest$canvasAspect(canvas),
        ew: images,
        f8: $author$project$IIIF$Manifest$canvasLabel(canvas)
      }
    );
  };
  var $author$project$IIIF$Manifest$toManifest = function(_v0) {
    var iiifManifest = _v0.b;
    return iiifManifest;
  };
  var $author$project$IIIF$Manifest$withManifest = F2(
    function(accessor, manifest) {
      return accessor(
        $author$project$IIIF$Manifest$toManifest(manifest)
      );
    }
  );
  var $author$project$IIIF$Manifest$toCanvases = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.d5;
    }
  );
  var $author$project$Model$manifestToPages = function(iiifManifest) {
    return A2(
      $elm$core$List$filterMap,
      $author$project$Model$canvasToPage,
      $author$project$IIIF$Manifest$toCanvases(iiifManifest)
    );
  };
  var $author$project$IIIF$Manifest$manifestViewingLayout = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.fv;
    }
  );
  var $elm$json$Json$Encode$float = _Json_wrap;
  var $elm$json$Json$Encode$list = F2(
    function(func, entries) {
      return _Json_wrap(
        A3(
          $elm$core$List$foldl,
          _Json_addEntry(func),
          _Json_emptyArray(0),
          entries
        )
      );
    }
  );
  var $author$project$Main$pageAspectsUpdated = _Platform_outgoingPort(
    "pageAspectsUpdated",
    $elm$json$Json$Encode$list($elm$json$Json$Encode$float)
  );
  var $author$project$Model$primaryImage = function(page) {
    var _v0 = $elm$core$List$head(
      A2(
        $elm$core$List$filter,
        function($) {
          return $.dp;
        },
        page.ew
      )
    );
    if (!_v0.$) {
      var image = _v0.a;
      return $elm$core$Maybe$Just(image);
    } else {
      return $elm$core$List$head(page.ew);
    }
  };
  var $author$project$Main$tileSourcesUpdated = _Platform_outgoingPort(
    "tileSourcesUpdated",
    $elm$json$Json$Encode$list($elm$json$Json$Encode$string)
  );
  var $author$project$IIIF$Manifest$toRanges = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.e$;
    }
  );
  var $author$project$IIIF$Manifest$toViewingDirection = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.fu;
    }
  );
  var $author$project$Main$viewingDirectionToString = function(direction) {
    switch (direction) {
      case 0:
        return "ltr";
      case 1:
        return "rtl";
      case 2:
        return "ltr";
      default:
        return "ltr";
    }
  };
  var $author$project$Main$zoomLevelUpdated = _Platform_outgoingPort("zoomLevelUpdated", $elm$json$Json$Encode$float);
  var $author$project$Main$handleManifestLoaded = F2(
    function(model, manifest) {
      var viewingDirection = $author$project$IIIF$Manifest$toViewingDirection(manifest);
      var pages = $author$project$Model$manifestToPages(manifest);
      var tileSources = A2(
        $elm$core$List$filterMap,
        A2(
          $elm$core$Basics$composeR,
          $author$project$Model$primaryImage,
          $elm$core$Maybe$map(
            function($) {
              return $.cQ;
            }
          )
        ),
        pages
      );
      var pagedLayout = $author$project$IIIF$Manifest$isPagedLayout(
        $author$project$IIIF$Manifest$manifestViewingLayout(manifest)
      );
      var shiftByOne = pagedLayout || viewingDirection === 1;
      var viewMode = pagedLayout ? 1 : 0;
      var pageAspects = A2(
        $elm$core$List$map,
        function($) {
          return $.bU;
        },
        pages
      );
      var layoutMode = A2($author$project$Main$layoutModeToString, viewMode, shiftByOne);
      var direction = $author$project$Main$viewingDirectionToString(viewingDirection);
      var canvasIndexMap = $elm$core$Dict$fromList(
        A2(
          $elm$core$List$indexedMap,
          F2(
            function(index, canvas) {
              return _Utils_Tuple2(canvas.f2, index);
            }
          ),
          $author$project$IIIF$Manifest$toCanvases(manifest)
        )
      );
      var rangeIndexMap = A2(
        $elm$core$Maybe$withDefault,
        $elm$core$Dict$empty,
        A2(
          $elm$core$Maybe$map,
          $author$project$Main$buildRangeIndexMap(canvasIndexMap),
          $author$project$IIIF$Manifest$toRanges(manifest)
        )
      );
      return _Utils_Tuple2(
        _Utils_update(
          model,
          {
            d4: canvasIndexMap,
            el: $author$project$Filters$resetFilters,
            ax: false,
            dA: pages,
            e_: rangeIndexMap,
            aR: $author$project$Model$Loaded(manifest),
            V: $elm$core$List$isEmpty(pages) ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just(0),
            bG: shiftByOne,
            fn: tileSources,
            bN: viewMode
          }
        ),
        $elm$core$Platform$Cmd$batch(
          _List_fromArray(
            [
              $author$project$Main$tileSourcesUpdated(tileSources),
              $author$project$Main$pageAspectsUpdated(pageAspects),
              $author$project$Main$zoomLevelUpdated(1),
              $author$project$Main$layoutConfigUpdated(
                { eb: direction, eK: layoutMode }
              )
            ]
          )
        )
      );
    }
  );
  var $author$project$Main$httpErrorToString = function(err) {
    switch (err.$) {
      case 0:
        var url = err.a;
        return "Bad URL: " + url;
      case 1:
        return "Request timed out.";
      case 2:
        return "Network error.";
      case 3:
        var metadata = err.a;
        return "HTTP error: " + $elm$core$String$fromInt(metadata.gW);
      default:
        var message = err.c;
        return "Bad response body: " + message;
    }
  };
  var $elm$core$Set$insert = F2(
    function(key, _v0) {
      var dict = _v0;
      return A3($elm$core$Dict$insert, key, 0, dict);
    }
  );
  var $author$project$Main$layoutModeUpdated = _Platform_outgoingPort("layoutModeUpdated", $elm$json$Json$Encode$string);
  var $elm$core$Dict$member = F2(
    function(key, dict) {
      var _v0 = A2($elm$core$Dict$get, key, dict);
      if (!_v0.$) {
        return true;
      } else {
        return false;
      }
    }
  );
  var $elm$core$Set$member = F2(
    function(key, _v0) {
      var dict = _v0;
      return A2($elm$core$Dict$member, key, dict);
    }
  );
  var $elm$core$Platform$Cmd$none = $elm$core$Platform$Cmd$batch(_List_Nil);
  var $elm$core$Set$remove = F2(
    function(key, _v0) {
      var dict = _v0;
      return A2($elm$core$Dict$remove, key, dict);
    }
  );
  var $author$project$Main$replaceCollectionById = F3(
    function(collectionId, replacement, collection) {
      var rebuildUp = F2(
        function(updatedChild, stack) {
          rebuildUp:
            while (true) {
              if (!stack.b) {
                return updatedChild;
              } else {
                var frame = stack.a;
                var rest = stack.b;
                var baseCollection = frame.w;
                var $temp$updatedChild = _Utils_update(
                  baseCollection,
                  {
                    eE: _Utils_ap(
                      $elm$core$List$reverse(
                        A2(
                          $elm$core$List$cons,
                          $author$project$IIIF$Manifest$CollectionItem(updatedChild),
                          frame.ab
                        )
                      ),
                      frame.P
                    )
                  }
                ), $temp$stack = rest;
                updatedChild = $temp$updatedChild;
                stack = $temp$stack;
                continue rebuildUp;
              }
            }
        }
      );
      var continueSearch = F2(
        function(updatedChild, stack) {
          if (!stack.b) {
            return updatedChild;
          } else {
            var frame = stack.a;
            var rest = stack.b;
            return A2(
              loopSearch,
              {
                ab: A2(
                  $elm$core$List$cons,
                  $author$project$IIIF$Manifest$CollectionItem(updatedChild),
                  frame.ab
                ),
                w: frame.w,
                P: frame.P
              },
              rest
            );
          }
        }
      );
      var loopSearch = F2(
        function(state, stack) {
          if (_Utils_eq(state.w.f2, collectionId)) {
            return A2(rebuildUp, replacement, stack);
          } else {
            var _v1 = state.P;
            if (!_v1.b) {
              var baseCollection = state.w;
              return A2(
                continueSearch,
                _Utils_update(
                  baseCollection,
                  {
                    eE: $elm$core$List$reverse(state.ab)
                  }
                ),
                stack
              );
            } else {
              var item = _v1.a;
              var rest = _v1.b;
              if (!item.$) {
                var nested = item.a;
                return A2(
                  loopSearch,
                  { ab: _List_Nil, w: nested, P: nested.eE },
                  A2(
                    $elm$core$List$cons,
                    { ab: state.ab, w: state.w, P: rest },
                    stack
                  )
                );
              } else {
                return A2(
                  loopSearch,
                  _Utils_update(
                    state,
                    {
                      ab: A2($elm$core$List$cons, item, state.ab),
                      P: rest
                    }
                  ),
                  stack
                );
              }
            }
          }
        }
      );
      return A2(
        loopSearch,
        { ab: _List_Nil, w: collection, P: collection.eE },
        _List_Nil
      );
    }
  );
  var $author$project$IIIF$Decoders$ManifestDecoders$contextListDecoder = function(contextValues) {
    return A2($elm$core$List$member, $author$project$IIIF$Manifest$iiifV3PresentationContextString, contextValues) ? A2(
      $elm$json$Json$Decode$map,
      $author$project$IIIF$Manifest$IIIFManifest(1),
      $author$project$IIIF$Decoders$V3PresentationDecoders$v3iiifManifestDecoder
    ) : A2(
      $elm$json$Json$Decode$map,
      $author$project$IIIF$Manifest$IIIFManifest(0),
      $author$project$IIIF$Decoders$V2PresentationDecoders$v2iiifManifestDecoder
    );
  };
  var $author$project$IIIF$Decoders$ManifestDecoders$contextStringDecoder = function(contextValue) {
    return _Utils_eq(contextValue, $author$project$IIIF$Manifest$iiifV3PresentationContextString) ? A2(
      $elm$json$Json$Decode$map,
      $author$project$IIIF$Manifest$IIIFManifest(1),
      $author$project$IIIF$Decoders$V3PresentationDecoders$v3iiifManifestDecoder
    ) : A2(
      $elm$json$Json$Decode$map,
      $author$project$IIIF$Manifest$IIIFManifest(0),
      $author$project$IIIF$Decoders$V2PresentationDecoders$v2iiifManifestDecoder
    );
  };
  var $author$project$IIIF$Decoders$ManifestDecoders$manifestDecoder = $elm$json$Json$Decode$oneOf(
    _List_fromArray(
      [
        A2(
          $elm$json$Json$Decode$andThen,
          $author$project$IIIF$Decoders$ManifestDecoders$contextStringDecoder,
          A2($elm$json$Json$Decode$field, "@context", $elm$json$Json$Decode$string)
        ),
        A2(
          $elm$json$Json$Decode$andThen,
          $author$project$IIIF$Decoders$ManifestDecoders$contextListDecoder,
          A2(
            $elm$json$Json$Decode$field,
            "@context",
            $elm$json$Json$Decode$list($elm$json$Json$Decode$string)
          )
        )
      ]
    )
  );
  var $author$project$IIIF$Request$requestManifest = F3(
    function(responseMsg, acceptHeaders, manifest) {
      return A3(
        $author$project$IIIF$Request$request,
        acceptHeaders,
        A2($jzxhuang$http_extras$Http$Detailed$expectJson, responseMsg, $author$project$IIIF$Decoders$ManifestDecoders$manifestDecoder),
        manifest
      );
    }
  );
  var $elm$json$Json$Encode$null = _Json_encodeNull;
  var $author$project$Main$saveFilteredImage = _Platform_outgoingPort(
    "saveFilteredImage",
    function($) {
      return $elm$json$Json$Encode$null;
    }
  );
  var $author$project$Msg$ClientNotifiedScrollThumbs = function(a) {
    return { $: 12, a };
  };
  var $elm$core$Task$onError = _Scheduler_onError;
  var $elm$core$Task$attempt = F2(
    function(resultToMessage, task) {
      return $elm$core$Task$command(
        A2(
          $elm$core$Task$onError,
          A2(
            $elm$core$Basics$composeL,
            A2($elm$core$Basics$composeL, $elm$core$Task$succeed, resultToMessage),
            $elm$core$Result$Err
          ),
          A2(
            $elm$core$Task$andThen,
            A2(
              $elm$core$Basics$composeL,
              A2($elm$core$Basics$composeL, $elm$core$Task$succeed, resultToMessage),
              $elm$core$Result$Ok
            ),
            task
          )
        )
      );
    }
  );
  var $elm$browser$Browser$Dom$getElement = _Browser_getElement;
  var $elm$browser$Browser$Dom$getViewportOf = _Browser_getViewportOf;
  var $elm$core$Task$map3 = F4(
    function(func, taskA, taskB, taskC) {
      return A2(
        $elm$core$Task$andThen,
        function(a) {
          return A2(
            $elm$core$Task$andThen,
            function(b) {
              return A2(
                $elm$core$Task$andThen,
                function(c) {
                  return $elm$core$Task$succeed(
                    A3(func, a, b, c)
                  );
                },
                taskC
              );
            },
            taskB
          );
        },
        taskA
      );
    }
  );
  var $elm$browser$Browser$Dom$setViewportOf = _Browser_setViewportOf;
  var $elm$core$Process$sleep = _Process_sleep;
  var $author$project$Main$scrollThumbsToIndex = F2(
    function(showThumbs, index) {
      if (showThumbs) {
        var delayedTask = A2(
          $elm$core$Task$andThen,
          function(_v0) {
            var thumbId = "thumb-" + $elm$core$String$fromInt(index);
            return A2(
              $elm$core$Task$andThen,
              $elm$core$Basics$identity,
              A4(
                $elm$core$Task$map3,
                F3(
                  function(thumb, container, viewport) {
                    return A3(
                      $elm$browser$Browser$Dom$setViewportOf,
                      "thumbs",
                      0,
                      A2($elm$core$Basics$max, 0, thumb.ef.cY - container.ef.cY + viewport.ha.cY)
                    );
                  }
                ),
                $elm$browser$Browser$Dom$getElement(thumbId),
                $elm$browser$Browser$Dom$getElement("thumbs"),
                $elm$browser$Browser$Dom$getViewportOf("thumbs")
              )
            );
          },
          $elm$core$Process$sleep(0)
        );
        return A2($elm$core$Task$attempt, $author$project$Msg$ClientNotifiedScrollThumbs, delayedTask);
      } else {
        return $elm$core$Platform$Cmd$none;
      }
    }
  );
  var $elm$json$Json$Encode$int = _Json_wrap;
  var $author$project$Main$scrollToIndex = _Platform_outgoingPort("scrollToIndex", $elm$json$Json$Encode$int);
  var $elm$core$List$drop = F2(
    function(n, list) {
      drop:
        while (true) {
          if (n <= 0) {
            return list;
          } else {
            if (!list.b) {
              return list;
            } else {
              var x = list.a;
              var xs = list.b;
              var $temp$n = n - 1, $temp$list = xs;
              n = $temp$n;
              list = $temp$list;
              continue drop;
            }
          }
        }
    }
  );
  var $elm$json$Json$Encode$bool = _Json_wrap;
  var $author$project$Main$filterPreviewUpdated = _Platform_outgoingPort(
    "filterPreviewUpdated",
    function($) {
      return $elm$json$Json$Encode$object(
        _List_fromArray(
          [
            _Utils_Tuple2(
              "aspect",
              $elm$json$Json$Encode$float($.bU)
            ),
            _Utils_Tuple2(
              "filters",
              (function($2) {
                return $elm$json$Json$Encode$object(
                  _List_fromArray(
                    [
                      _Utils_Tuple2(
                        "adaptiveEnabled",
                        $elm$json$Json$Encode$bool($2.c_)
                      ),
                      _Utils_Tuple2(
                        "adaptiveOffset",
                        $elm$json$Json$Encode$int($2.bR)
                      ),
                      _Utils_Tuple2(
                        "adaptiveWindow",
                        $elm$json$Json$Encode$int($2.bS)
                      ),
                      _Utils_Tuple2(
                        "brightness",
                        $elm$json$Json$Encode$int($2.bW)
                      ),
                      _Utils_Tuple2(
                        "brightnessEnabled",
                        $elm$json$Json$Encode$bool($2.c4)
                      ),
                      _Utils_Tuple2(
                        "ccBlue",
                        $elm$json$Json$Encode$int($2.bX)
                      ),
                      _Utils_Tuple2(
                        "ccBlueEnabled",
                        $elm$json$Json$Encode$bool($2.c5)
                      ),
                      _Utils_Tuple2(
                        "ccGreen",
                        $elm$json$Json$Encode$int($2.bY)
                      ),
                      _Utils_Tuple2(
                        "ccGreenEnabled",
                        $elm$json$Json$Encode$bool($2.c6)
                      ),
                      _Utils_Tuple2(
                        "ccRed",
                        $elm$json$Json$Encode$int($2.bZ)
                      ),
                      _Utils_Tuple2(
                        "ccRedEnabled",
                        $elm$json$Json$Encode$bool($2.c7)
                      ),
                      _Utils_Tuple2(
                        "colorReplaceBlend",
                        $elm$json$Json$Encode$float($2.b_)
                      ),
                      _Utils_Tuple2(
                        "colorReplaceEnabled",
                        $elm$json$Json$Encode$bool($2.c9)
                      ),
                      _Utils_Tuple2(
                        "colorReplacePreserveLum",
                        $elm$json$Json$Encode$bool($2.da)
                      ),
                      _Utils_Tuple2(
                        "colorReplaceSource",
                        $elm$json$Json$Encode$string($2.b$)
                      ),
                      _Utils_Tuple2(
                        "colorReplaceTarget",
                        $elm$json$Json$Encode$string($2.b0)
                      ),
                      _Utils_Tuple2(
                        "colorReplaceTolerance",
                        $elm$json$Json$Encode$int($2.b1)
                      ),
                      _Utils_Tuple2(
                        "colormapCenter",
                        $elm$json$Json$Encode$int($2.b2)
                      ),
                      _Utils_Tuple2(
                        "colormapEnabled",
                        $elm$json$Json$Encode$bool($2.db)
                      ),
                      _Utils_Tuple2(
                        "colormapPreset",
                        $elm$json$Json$Encode$string($2.b3)
                      ),
                      _Utils_Tuple2(
                        "contrast",
                        $elm$json$Json$Encode$float($2.b4)
                      ),
                      _Utils_Tuple2(
                        "contrastEnabled",
                        $elm$json$Json$Encode$bool($2.dd)
                      ),
                      _Utils_Tuple2(
                        "convolutionEnabled",
                        $elm$json$Json$Encode$bool($2.de)
                      ),
                      _Utils_Tuple2(
                        "convolutionPreset",
                        $elm$json$Json$Encode$string($2.b5)
                      ),
                      _Utils_Tuple2(
                        "flip",
                        $elm$json$Json$Encode$bool($2.di)
                      ),
                      _Utils_Tuple2(
                        "gamma",
                        $elm$json$Json$Encode$float($2.ca)
                      ),
                      _Utils_Tuple2(
                        "gammaEnabled",
                        $elm$json$Json$Encode$bool($2.dl)
                      ),
                      _Utils_Tuple2(
                        "grayscale",
                        $elm$json$Json$Encode$bool($2.dm)
                      ),
                      _Utils_Tuple2(
                        "hue",
                        $elm$json$Json$Encode$int($2.ce)
                      ),
                      _Utils_Tuple2(
                        "hueEnabled",
                        $elm$json$Json$Encode$bool($2.dn)
                      ),
                      _Utils_Tuple2(
                        "invert",
                        $elm$json$Json$Encode$bool($2.$7)
                      ),
                      _Utils_Tuple2(
                        "morphEnabled",
                        $elm$json$Json$Encode$bool($2.dt)
                      ),
                      _Utils_Tuple2(
                        "morphKernel",
                        $elm$json$Json$Encode$int($2.cl)
                      ),
                      _Utils_Tuple2(
                        "morphOperation",
                        $elm$json$Json$Encode$string($2.cm)
                      ),
                      _Utils_Tuple2(
                        "normalizeEnabled",
                        $elm$json$Json$Encode$bool($2.dw)
                      ),
                      _Utils_Tuple2(
                        "normalizeStrength",
                        $elm$json$Json$Encode$float($2.cn)
                      ),
                      _Utils_Tuple2(
                        "pcaEnabled",
                        $elm$json$Json$Encode$bool($2.dB)
                      ),
                      _Utils_Tuple2(
                        "pcaMode",
                        $elm$json$Json$Encode$string($2.cv)
                      ),
                      _Utils_Tuple2(
                        "pseudoColorBlue",
                        $elm$json$Json$Encode$float($2.cw)
                      ),
                      _Utils_Tuple2(
                        "pseudoColorEnabled",
                        $elm$json$Json$Encode$bool($2.dE)
                      ),
                      _Utils_Tuple2(
                        "pseudoColorGreen",
                        $elm$json$Json$Encode$float($2.cx)
                      ),
                      _Utils_Tuple2(
                        "pseudoColorMode",
                        $elm$json$Json$Encode$string($2.cy)
                      ),
                      _Utils_Tuple2(
                        "pseudoColorRed",
                        $elm$json$Json$Encode$float($2.cz)
                      ),
                      _Utils_Tuple2(
                        "rotation",
                        $elm$json$Json$Encode$int($2.cD)
                      ),
                      _Utils_Tuple2(
                        "saturation",
                        $elm$json$Json$Encode$int($2.cH)
                      ),
                      _Utils_Tuple2(
                        "saturationEnabled",
                        $elm$json$Json$Encode$bool($2.dG)
                      ),
                      _Utils_Tuple2(
                        "threshold",
                        $elm$json$Json$Encode$int($2.cP)
                      ),
                      _Utils_Tuple2(
                        "thresholdEnabled",
                        $elm$json$Json$Encode$bool($2.dP)
                      ),
                      _Utils_Tuple2(
                        "unsharpAmount",
                        $elm$json$Json$Encode$float($2.cS)
                      ),
                      _Utils_Tuple2(
                        "unsharpEnabled",
                        $elm$json$Json$Encode$bool($2.dQ)
                      ),
                      _Utils_Tuple2(
                        "vibrance",
                        $elm$json$Json$Encode$int($2.cU)
                      ),
                      _Utils_Tuple2(
                        "vibranceEnabled",
                        $elm$json$Json$Encode$bool($2.dR)
                      )
                    ]
                  )
                );
              })($.el)
            ),
            _Utils_Tuple2(
              "tileSource",
              $elm$json$Json$Encode$string($.cQ)
            )
          ]
        )
      );
    }
  );
  var $author$project$Model$getPageAt = F2(
    function(index, model) {
      return $elm$core$List$head(
        A2($elm$core$List$drop, index, model.dA)
      );
    }
  );
  var $author$project$Main$sendPageViewPreview = function(model) {
    return model.ct ? A2(
      $elm$core$Maybe$withDefault,
      $elm$core$Platform$Cmd$none,
      A2(
        $elm$core$Maybe$andThen,
        function(page) {
          return A2(
            $elm$core$Maybe$map,
            function(image) {
              return $author$project$Main$filterPreviewUpdated(
                { bU: page.bU, el: model.el, cQ: image.cQ }
              );
            },
            $elm$core$List$head(
              A2($elm$core$List$drop, model.ao, page.ew)
            )
          );
        },
        A2(
          $elm$core$Maybe$andThen,
          function(index) {
            return A2($author$project$Model$getPageAt, index, model);
          },
          model.V
        )
      )
    ) : $elm$core$Platform$Cmd$none;
  };
  var $author$project$Main$setFullscreen = _Platform_outgoingPort("setFullscreen", $elm$json$Json$Encode$bool);
  var $author$project$Filters$updateFilters = F2(
    function(updater, model) {
      return _Utils_update(
        model,
        {
          el: updater(model.el)
        }
      );
    }
  );
  var $author$project$Main$zoomBy = _Platform_outgoingPort("zoomBy", $elm$json$Json$Encode$float);
  var $author$project$Main$updateZoom = F2(
    function(model, factor) {
      return _Utils_Tuple2(
        model,
        $author$project$Main$zoomBy(factor)
      );
    }
  );
  var $author$project$Main$zoomInFactor = 1.6;
  var $author$project$Main$zoomOutFactor = 1 / $author$project$Main$zoomInFactor;
  var $author$project$Main$update = F2(
    function(msg, model) {
      switch (msg.$) {
        case 0:
          var enabled = msg.a;
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { b9: enabled }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 1:
          var result = msg.a;
          if (!result.$) {
            var _v2 = result.a;
            var manifest = _v2.b;
            return A2($author$project$Main$handleManifestLoaded, model, manifest);
          } else {
            var err = result.a;
            return _Utils_Tuple2(
              _Utils_update(
                model,
                {
                  ax: false,
                  aR: $author$project$Model$Failed(
                    $author$project$Main$httpErrorToString(err)
                  )
                }
              ),
              $elm$core$Platform$Cmd$none
            );
          }
        case 2:
          var result = msg.a;
          if (!result.$) {
            var _v4 = result.a;
            var resource = _v4.b;
            if (!resource.$) {
              var manifest = resource.a;
              var _v6 = A2($author$project$Main$handleManifestLoaded, model, manifest);
              var nextModel = _v6.a;
              var cmd = _v6.b;
              return _Utils_Tuple2(
                _Utils_update(
                  nextModel,
                  {
                    br: false,
                    O: $author$project$Model$ResourceLoadedManifest(manifest)
                  }
                ),
                cmd
              );
            } else {
              var _v7 = resource.a;
              var version = _v7.a;
              var collection = _v7.b;
              return _Utils_Tuple2(
                _Utils_update(
                  model,
                  {
                    br: true,
                    ax: false,
                    O: $author$project$Model$ResourceLoadedCollection(
                      {
                        w: A2($author$project$IIIF$Manifest$IIIFCollection, version, collection),
                        bt: $elm$core$Set$empty,
                        ch: $elm$core$Set$empty,
                        am: $elm$core$Set$empty,
                        e9: $elm$core$Maybe$Nothing
                      }
                    ),
                    aR: $author$project$Model$NotRequested
                  }
                ),
                $elm$core$Platform$Cmd$none
              );
            }
          } else {
            var err = result.a;
            return _Utils_Tuple2(
              _Utils_update(
                model,
                {
                  ax: false,
                  O: $author$project$Model$ResourceFailed(
                    $author$project$Main$httpErrorToString(err)
                  )
                }
              ),
              $elm$core$Platform$Cmd$none
            );
          }
        case 3:
          var collectionId = msg.a;
          var _v8 = model.O;
          if (_v8.$ === 3) {
            var collectionState = _v8.a;
            var isExpanded = A2($elm$core$Set$member, collectionId, collectionState.bt);
            var nextExpandedIds = isExpanded ? A2($elm$core$Set$remove, collectionId, collectionState.bt) : A2($elm$core$Set$insert, collectionId, collectionState.bt);
            var _v9 = collectionState.w;
            var rootCollection = _v9.b;
            var isItemsEmpty = A2(
              $elm$core$Maybe$withDefault,
              true,
              A2(
                $elm$core$Maybe$map,
                A2(
                  $elm$core$Basics$composeR,
                  function($) {
                    return $.eE;
                  },
                  $elm$core$List$isEmpty
                ),
                A2($author$project$Main$findCollectionById, collectionId, rootCollection)
              )
            );
            var shouldRequest = isItemsEmpty && (!A2($elm$core$Set$member, collectionId, collectionState.ch) && !A2($elm$core$Set$member, collectionId, collectionState.am));
            var nextLoadingIds = shouldRequest ? A2($elm$core$Set$insert, collectionId, collectionState.am) : collectionState.am;
            var nextState = _Utils_update(
              collectionState,
              { bt: nextExpandedIds, am: nextLoadingIds }
            );
            return _Utils_Tuple2(
              _Utils_update(
                model,
                {
                  O: $author$project$Model$ResourceLoadedCollection(nextState)
                }
              ),
              shouldRequest ? A3(
                $author$project$IIIF$Request$requestResource,
                $author$project$Msg$ServerRespondedWithCollectionItem(collectionId),
                model.aG,
                collectionId
              ) : $elm$core$Platform$Cmd$none
            );
          } else {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          }
        case 4:
          var collectionId = msg.a;
          var result = msg.b;
          var _v10 = model.O;
          if (_v10.$ === 3) {
            var collectionState = _v10.a;
            var nextLoadingIds = A2($elm$core$Set$remove, collectionId, collectionState.am);
            if (!result.$) {
              var _v12 = result.a;
              var resource = _v12.b;
              if (resource.$ === 1) {
                var _v14 = resource.a;
                var fetchedCollection = _v14.b;
                var _v15 = collectionState.w;
                var rootVersion = _v15.a;
                var rootCollection = _v15.b;
                var nextCollection = A3($author$project$Main$replaceCollectionById, collectionId, fetchedCollection, rootCollection);
                var nextState = _Utils_update(
                  collectionState,
                  {
                    w: A2($author$project$IIIF$Manifest$IIIFCollection, rootVersion, nextCollection),
                    ch: A2($elm$core$Set$insert, collectionId, collectionState.ch),
                    am: nextLoadingIds
                  }
                );
                return _Utils_Tuple2(
                  _Utils_update(
                    model,
                    {
                      O: $author$project$Model$ResourceLoadedCollection(nextState)
                    }
                  ),
                  $elm$core$Platform$Cmd$none
                );
              } else {
                return _Utils_Tuple2(
                  _Utils_update(
                    model,
                    {
                      O: $author$project$Model$ResourceLoadedCollection(
                        _Utils_update(
                          collectionState,
                          { am: nextLoadingIds }
                        )
                      )
                    }
                  ),
                  $elm$core$Platform$Cmd$none
                );
              }
            } else {
              return _Utils_Tuple2(
                _Utils_update(
                  model,
                  {
                    O: $author$project$Model$ResourceLoadedCollection(
                      _Utils_update(
                        collectionState,
                        { am: nextLoadingIds }
                      )
                    )
                  }
                ),
                $elm$core$Platform$Cmd$none
              );
            }
          } else {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          }
        case 5:
          var manifestId = msg.a;
          var manifestUrl = msg.b;
          var _v16 = model.O;
          if (_v16.$ === 3) {
            var collectionState = _v16.a;
            return _Utils_Tuple2(
              _Utils_update(
                model,
                {
                  ax: true,
                  O: $author$project$Model$ResourceLoadedCollection(
                    _Utils_update(
                      collectionState,
                      {
                        e9: $elm$core$Maybe$Just(manifestId)
                      }
                    )
                  ),
                  aR: $author$project$Model$Loading
                }
              ),
              A3($author$project$IIIF$Request$requestManifest, $author$project$Msg$ServerRespondedWithManifestFromCollection, model.aG, manifestUrl)
            );
          } else {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          }
        case 6:
          var result = msg.a;
          if (!result.$) {
            var _v18 = result.a;
            var manifest = _v18.b;
            return A2($author$project$Main$handleManifestLoaded, model, manifest);
          } else {
            var err = result.a;
            return _Utils_Tuple2(
              _Utils_update(
                model,
                {
                  ax: false,
                  aR: $author$project$Model$Failed(
                    $author$project$Main$httpErrorToString(err)
                  )
                }
              ),
              $elm$core$Platform$Cmd$none
            );
          }
        case 7:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { br: !model.br }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 8:
          var clientX = msg.a;
          return _Utils_Tuple2(
            _Utils_update(
              model,
              {
                bq: $elm$core$Maybe$Just(
                  { cL: model.c8, cM: clientX }
                )
              }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 9:
          var clientX = msg.a;
          var _v19 = model.bq;
          if (!_v19.$) {
            var drag = _v19.a;
            var nextWidth = A3($elm$core$Basics$clamp, 240, 480, drag.cL + (clientX - drag.cM));
            return _Utils_Tuple2(
              _Utils_update(
                model,
                { c8: nextWidth }
              ),
              $elm$core$Platform$Cmd$none
            );
          } else {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          }
        case 10:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { bq: $elm$core$Maybe$Nothing }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 11:
          var index = msg.a;
          var nextModel = _Utils_update(
            model,
            {
              ao: 0,
              V: $elm$core$Maybe$Just(index),
              aE: false
            }
          );
          return _Utils_Tuple2(
            nextModel,
            $elm$core$Platform$Cmd$batch(
              _List_fromArray(
                [
                  A2($author$project$Main$scrollThumbsToIndex, nextModel.D === 1, index),
                  $author$project$Main$sendPageViewPreview(nextModel)
                ]
              )
            )
          );
        case 12:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { aE: false }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 13:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { O: $author$project$Model$ResourceLoading, aR: $author$project$Model$Loading }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 14:
          var index = msg.a;
          var nextModel = _Utils_update(
            model,
            {
              ao: 0,
              V: $elm$core$Maybe$Just(index),
              D: $author$project$Main$ensureSidebarVisible(model.D),
              aE: false
            }
          );
          return _Utils_Tuple2(
            nextModel,
            $elm$core$Platform$Cmd$batch(
              _List_fromArray(
                [
                  $author$project$Main$scrollToIndex(index),
                  A2($author$project$Main$scrollThumbsToIndex, nextModel.D === 1, index),
                  $author$project$Main$sendPageViewPreview(nextModel)
                ]
              )
            )
          );
        case 15:
          var toggle = msg.a;
          var enabled = msg.b;
          var nextModel = A2(
            $author$project$Filters$updateFilters,
            A2($author$project$Filters$applyFilterToggle, toggle, enabled),
            model
          );
          return _Utils_Tuple2(
            nextModel,
            $author$project$Main$sendPageViewPreview(nextModel)
          );
        case 16:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { D: 3 }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 17:
          var nextModel = _Utils_update(
            model,
            {
              ao: 0,
              ct: true,
              cu: true,
              D: $author$project$Main$ensureSidebarVisible(model.D)
            }
          );
          return _Utils_Tuple2(
            nextModel,
            $author$project$Main$sendPageViewPreview(nextModel)
          );
        case 18:
          var nextModel = _Utils_update(
            model,
            { el: $author$project$Filters$resetFilters, cs: false, ao: 0, ct: false }
          );
          return _Utils_Tuple2(nextModel, $elm$core$Platform$Cmd$none);
        case 19:
          return _Utils_Tuple2(
            model,
            $author$project$Main$saveFilteredImage(0)
          );
        case 20:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { cs: !model.cs }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 21:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { cu: !model.cu }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 22:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { dr: true }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 23:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { dr: false }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 24:
          var _v20 = model.V;
          if (!_v20.$) {
            var index = _v20.a;
            if (index > 0) {
              var nextIndex = index - 1;
              var nextModel = _Utils_update(
                model,
                {
                  ao: 0,
                  V: $elm$core$Maybe$Just(nextIndex),
                  aE: false
                }
              );
              return _Utils_Tuple2(
                nextModel,
                $elm$core$Platform$Cmd$batch(
                  _List_fromArray(
                    [
                      $author$project$Main$scrollToIndex(nextIndex),
                      A2($author$project$Main$scrollThumbsToIndex, nextModel.D === 1, nextIndex),
                      $author$project$Main$sendPageViewPreview(nextModel)
                    ]
                  )
                )
              );
            } else {
              return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
            }
          } else {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          }
        case 25:
          var _v21 = model.V;
          if (!_v21.$) {
            var index = _v21.a;
            var lastIndex = $elm$core$List$length(model.dA) - 1;
            if (_Utils_cmp(index, lastIndex) < 0) {
              var nextIndex = index + 1;
              var nextModel = _Utils_update(
                model,
                {
                  ao: 0,
                  V: $elm$core$Maybe$Just(nextIndex),
                  aE: false
                }
              );
              return _Utils_Tuple2(
                nextModel,
                $elm$core$Platform$Cmd$batch(
                  _List_fromArray(
                    [
                      $author$project$Main$scrollToIndex(nextIndex),
                      A2($author$project$Main$scrollThumbsToIndex, nextModel.D === 1, nextIndex),
                      $author$project$Main$sendPageViewPreview(nextModel)
                    ]
                  )
                )
              );
            } else {
              return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
            }
          } else {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          }
        case 26:
          var nextFullscreen = !model.b9;
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { b9: nextFullscreen }
            ),
            $author$project$Main$setFullscreen(nextFullscreen)
          );
        case 27:
          var rangeId = msg.a;
          var maybeIndex = msg.b;
          var scrollCmd = (function() {
            if (!maybeIndex.$) {
              var index2 = maybeIndex.a;
              return $author$project$Main$scrollToIndex(index2);
            } else {
              return $elm$core$Platform$Cmd$none;
            }
          })();
          var nextModel = _Utils_update(
            model,
            {
              bD: maybeIndex,
              V: (function() {
                if (!maybeIndex.$) {
                  var index2 = maybeIndex.a;
                  return $elm$core$Maybe$Just(index2);
                } else {
                  return model.V;
                }
              })(),
              fa: $elm$core$Maybe$Just(rangeId),
              D: $author$project$Main$ensureSidebarVisible(model.D),
              aE: true
            }
          );
          return _Utils_Tuple2(
            nextModel,
            $elm$core$Platform$Cmd$batch(
              _List_fromArray(
                [
                  scrollCmd,
                  $author$project$Main$sendPageViewPreview(nextModel)
                ]
              )
            )
          );
        case 28:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { D: 2 }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 29:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { dc: 0 }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 30:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { dc: 1 }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 31:
          return !model.D ? _Utils_Tuple2(
            _Utils_update(
              model,
              { D: 1 }
            ),
            $elm$core$Platform$Cmd$none
          ) : _Utils_Tuple2(
            _Utils_update(
              model,
              { D: 0 }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 32:
          var _v24 = model.bN;
          if (!_v24) {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          } else {
            var nextShift = !model.bG;
            return _Utils_Tuple2(
              _Utils_update(
                model,
                { bG: nextShift }
              ),
              $author$project$Main$layoutModeUpdated(
                A2($author$project$Main$layoutModeToString, 1, nextShift)
              )
            );
          }
        case 33:
          var thumbCmd = (function() {
            var _v26 = _Utils_Tuple2(model.bD, model.V);
            if (!_v26.a.$) {
              var index2 = _v26.a.a;
              return A2($author$project$Main$scrollThumbsToIndex, true, index2);
            } else {
              if (!_v26.b.$) {
                var _v27 = _v26.a;
                var index2 = _v26.b.a;
                return A2($author$project$Main$scrollThumbsToIndex, true, index2);
              } else {
                return $elm$core$Platform$Cmd$none;
              }
            }
          })();
          var nextModel = _Utils_update(
            model,
            { D: 1 }
          );
          var nextInstant = (function() {
            var _v25 = model.bD;
            if (!_v25.$) {
              return true;
            } else {
              return false;
            }
          })();
          return _Utils_Tuple2(
            _Utils_update(
              nextModel,
              { bD: $elm$core$Maybe$Nothing, aE: nextInstant }
            ),
            thumbCmd
          );
        case 34:
          var nextMode = (function() {
            var _v28 = model.bN;
            if (!_v28) {
              return 1;
            } else {
              return 0;
            }
          })();
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { bN: nextMode }
            ),
            $author$project$Main$layoutModeUpdated(
              A2($author$project$Main$layoutModeToString, nextMode, model.bG)
            )
          );
        case 35:
          var intFilter = msg.a;
          var raw = msg.b;
          var nextModel = A2(
            $author$project$Filters$updateFilters,
            A2($author$project$Filters$applyIntFilter, intFilter, raw),
            model
          );
          return _Utils_Tuple2(
            nextModel,
            $author$project$Main$sendPageViewPreview(nextModel)
          );
        case 36:
          var floatFilter = msg.a;
          var raw = msg.b;
          var nextModel = A2(
            $author$project$Filters$updateFilters,
            A2($author$project$Filters$applyFloatFilter, floatFilter, raw),
            model
          );
          return _Utils_Tuple2(
            nextModel,
            $author$project$Main$sendPageViewPreview(nextModel)
          );
        case 37:
          var stringFilter = msg.a;
          var raw = msg.b;
          var nextModel = A2(
            $author$project$Filters$updateFilters,
            A2($author$project$Filters$applyStringFilter, stringFilter, raw),
            model
          );
          return _Utils_Tuple2(
            nextModel,
            $author$project$Main$sendPageViewPreview(nextModel)
          );
        case 38:
          var isLoading = msg.a;
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { ax: isLoading }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 39:
          var clientX = msg.a;
          var _v29 = model.bH;
          if (!_v29.$) {
            var drag = _v29.a;
            var delta = drag.cM - clientX;
            var nextWidth = A3($elm$core$Basics$clamp, 220, 520, drag.cL + delta);
            return _Utils_Tuple2(
              _Utils_update(
                model,
                { dJ: nextWidth }
              ),
              $elm$core$Platform$Cmd$none
            );
          } else {
            return _Utils_Tuple2(model, $elm$core$Platform$Cmd$none);
          }
        case 40:
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { bH: $elm$core$Maybe$Nothing }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 41:
          var clientX = msg.a;
          return _Utils_Tuple2(
            _Utils_update(
              model,
              {
                bH: $elm$core$Maybe$Just(
                  { cL: model.dJ, cM: clientX }
                )
              }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 42:
          var zoom = msg.a;
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { fy: zoom }
            ),
            $elm$core$Platform$Cmd$none
          );
        case 43:
          return A2($author$project$Main$updateZoom, model, $author$project$Main$zoomInFactor);
        case 44:
          return A2($author$project$Main$updateZoom, model, $author$project$Main$zoomOutFactor);
        case 45:
          var index = msg.a;
          var nextModel = _Utils_update(
            model,
            { ao: index }
          );
          return _Utils_Tuple2(
            nextModel,
            $author$project$Main$sendPageViewPreview(nextModel)
          );
        default:
          var groupId = msg.a;
          var nextExpanded = A2($elm$core$Set$member, groupId, model.bu) ? A2($elm$core$Set$remove, groupId, model.bu) : A2($elm$core$Set$insert, groupId, model.bu);
          return _Utils_Tuple2(
            _Utils_update(
              model,
              { bu: nextExpanded }
            ),
            $elm$core$Platform$Cmd$none
          );
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$AllQuery = function(a) {
    return { $: 0, a };
  };
  var $rtfeldman$elm_css$Css$Media$all = $rtfeldman$elm_css$Css$Structure$AllQuery;
  var $rtfeldman$elm_css$Css$Media$feature = F2(
    function(key, _v0) {
      var value = _v0.g8;
      return {
        ej: key,
        g8: $elm$core$Maybe$Just(value)
      };
    }
  );
  var $rtfeldman$elm_css$Css$Media$maxWidth = function(value) {
    return A2($rtfeldman$elm_css$Css$Media$feature, "max-width", value);
  };
  var $rtfeldman$elm_css$Css$Preprocess$AppendProperty = function(a) {
    return { $: 0, a };
  };
  var $rtfeldman$elm_css$Css$property = F2(
    function(key, value) {
      return $rtfeldman$elm_css$Css$Preprocess$AppendProperty(key + (":" + value));
    }
  );
  var $rtfeldman$elm_css$Css$prop1 = F2(
    function(key, arg) {
      return A2($rtfeldman$elm_css$Css$property, key, arg.g8);
    }
  );
  var $rtfeldman$elm_css$Css$padding = $rtfeldman$elm_css$Css$prop1("padding");
  var $rtfeldman$elm_css$Css$Internal$lengthConverter = F3(
    function(units, unitLabel, numericValue) {
      return {
        dS: 0,
        d3: 0,
        a1: 0,
        M: 0,
        z: 0,
        a4: 0,
        ay: 0,
        a5: 0,
        a6: 0,
        aN: 0,
        aO: 0,
        al: 0,
        a7: 0,
        aB: numericValue,
        bc: 0,
        bf: unitLabel,
        bM: units,
        g8: _Utils_ap(
          $elm$core$String$fromFloat(numericValue),
          unitLabel
        )
      };
    }
  );
  var $rtfeldman$elm_css$Css$px = A2($rtfeldman$elm_css$Css$Internal$lengthConverter, 0, "px");
  var $rtfeldman$elm_css$Css$Preprocess$WithMedia = F2(
    function(a, b) {
      return { $: 4, a, b };
    }
  );
  var $rtfeldman$elm_css$Css$Media$withMedia = $rtfeldman$elm_css$Css$Preprocess$WithMedia;
  var $author$project$Styles$app = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(24)
      ),
      A2(
        $rtfeldman$elm_css$Css$Media$withMedia,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Media$all(
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Css$Media$maxWidth(
                    $rtfeldman$elm_css$Css$px(720)
                  )
                ]
              )
            )
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$padding(
              $rtfeldman$elm_css$Css$px(16)
            )
          ]
        )
      )
    ]
  );
  var $rtfeldman$elm_css$Css$Preprocess$ApplyStyles = function(a) {
    return { $: 6, a };
  };
  var $rtfeldman$elm_css$Css$Internal$property = F2(
    function(key, value) {
      return $rtfeldman$elm_css$Css$Preprocess$AppendProperty(key + (":" + value));
    }
  );
  var $rtfeldman$elm_css$Css$Internal$getOverloadedProperty = F3(
    function(functionName, desiredKey, style) {
      getOverloadedProperty:
        while (true) {
          switch (style.$) {
            case 0:
              var str = style.a;
              var key = A2(
                $elm$core$Maybe$withDefault,
                "",
                $elm$core$List$head(
                  A2($elm$core$String$split, ":", str)
                )
              );
              return A2($rtfeldman$elm_css$Css$Internal$property, desiredKey, key);
            case 1:
              var selector = style.a;
              return A2($rtfeldman$elm_css$Css$Internal$property, desiredKey, "elm-css-error-cannot-apply-" + (functionName + "-with-inapplicable-Style-for-selector"));
            case 2:
              var combinator = style.a;
              return A2($rtfeldman$elm_css$Css$Internal$property, desiredKey, "elm-css-error-cannot-apply-" + (functionName + "-with-inapplicable-Style-for-combinator"));
            case 3:
              var pseudoElement = style.a;
              return A2($rtfeldman$elm_css$Css$Internal$property, desiredKey, "elm-css-error-cannot-apply-" + (functionName + "-with-inapplicable-Style-for-pseudo-element setter"));
            case 4:
              return A2($rtfeldman$elm_css$Css$Internal$property, desiredKey, "elm-css-error-cannot-apply-" + (functionName + "-with-inapplicable-Style-for-media-query"));
            case 5:
              return A2($rtfeldman$elm_css$Css$Internal$property, desiredKey, "elm-css-error-cannot-apply-" + (functionName + "-with-inapplicable-Style-for-keyframes"));
            default:
              if (!style.a.b) {
                return A2($rtfeldman$elm_css$Css$Internal$property, desiredKey, "elm-css-error-cannot-apply-" + (functionName + "-with-empty-Style"));
              } else {
                if (!style.a.b.b) {
                  var _v1 = style.a;
                  var only = _v1.a;
                  var $temp$functionName = functionName, $temp$desiredKey = desiredKey, $temp$style = only;
                  functionName = $temp$functionName;
                  desiredKey = $temp$desiredKey;
                  style = $temp$style;
                  continue getOverloadedProperty;
                } else {
                  var _v2 = style.a;
                  var first = _v2.a;
                  var rest = _v2.b;
                  var $temp$functionName = functionName, $temp$desiredKey = desiredKey, $temp$style = $rtfeldman$elm_css$Css$Preprocess$ApplyStyles(rest);
                  functionName = $temp$functionName;
                  desiredKey = $temp$desiredKey;
                  style = $temp$style;
                  continue getOverloadedProperty;
                }
              }
          }
        }
    }
  );
  var $rtfeldman$elm_css$Css$Internal$lengthForOverloadedProperty = A3($rtfeldman$elm_css$Css$Internal$lengthConverter, 0, "", 0);
  var $rtfeldman$elm_css$Css$alignItems = function(fn) {
    return A3(
      $rtfeldman$elm_css$Css$Internal$getOverloadedProperty,
      "alignItems",
      "align-items",
      fn($rtfeldman$elm_css$Css$Internal$lengthForOverloadedProperty)
    );
  };
  var $rtfeldman$elm_css$Css$row = { dh: 0, bv: 0, g8: "row" };
  var $rtfeldman$elm_css$Css$column = _Utils_update(
    $rtfeldman$elm_css$Css$row,
    { g8: "column" }
  );
  var $rtfeldman$elm_css$Css$displayFlex = A2($rtfeldman$elm_css$Css$property, "display", "flex");
  var $rtfeldman$elm_css$Css$flexDirection = $rtfeldman$elm_css$Css$prop1("flex-direction");
  var $rtfeldman$elm_css$Css$flexStart = $rtfeldman$elm_css$Css$prop1("flex-start");
  var $author$project$Styles$appBody = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      A2($rtfeldman$elm_css$Css$property, "gap", "0"),
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$flexStart),
      A2(
        $rtfeldman$elm_css$Css$Media$withMedia,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Media$all(
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Css$Media$maxWidth(
                    $rtfeldman$elm_css$Css$px(720)
                  )
                ]
              )
            )
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column)
          ]
        )
      )
    ]
  );
  var $rtfeldman$elm_css$Css$flex = $rtfeldman$elm_css$Css$prop1("flex");
  var $rtfeldman$elm_css$Css$minHeight = $rtfeldman$elm_css$Css$prop1("min-height");
  var $rtfeldman$elm_css$Css$num = function(val) {
    return {
      aO: 0,
      al: 0,
      a7: 0,
      bB: 0,
      co: 0,
      aB: val,
      bf: "",
      bM: 0,
      g8: $elm$core$String$fromFloat(val)
    };
  };
  var $author$project$Styles$fullscreenBody = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$minHeight(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $author$project$Styles$appBodyFullscreen = $author$project$Styles$fullscreenBody;
  var $rtfeldman$elm_css$Css$height = $rtfeldman$elm_css$Css$prop1("height");
  var $rtfeldman$elm_css$Css$vh = A2($rtfeldman$elm_css$Css$Internal$lengthConverter, 0, "vh");
  var $author$project$Styles$appFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$minHeight(
        $rtfeldman$elm_css$Css$vh(100)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$vh(100)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column)
    ]
  );
  var $rtfeldman$elm_css$Css$center = $rtfeldman$elm_css$Css$prop1("center");
  var $rtfeldman$elm_css$Css$fontSize = $rtfeldman$elm_css$Css$prop1("font-size");
  var $rtfeldman$elm_css$Css$fontWeight = function(_v0) {
    var value = _v0.g8;
    return A2($rtfeldman$elm_css$Css$property, "font-weight", value);
  };
  var $rtfeldman$elm_css$Css$int = function(val) {
    return {
      aK: 0,
      cf: 0,
      aO: 0,
      al: 0,
      bB: 0,
      co: 0,
      aB: val,
      bf: "",
      bM: 0,
      g8: $elm$core$String$fromInt(val)
    };
  };
  var $rtfeldman$elm_css$Css$marginBottom = $rtfeldman$elm_css$Css$prop1("margin-bottom");
  var $rtfeldman$elm_css$Css$cssFunction = F2(
    function(funcName, args) {
      return funcName + ("(" + (A2($elm$core$String$join, ",", args) + ")"));
    }
  );
  var $rtfeldman$elm_css$Css$rgba = F4(
    function(r, g, b, alpha) {
      return {
        bm: alpha,
        bo: b,
        ak: 0,
        by: g,
        bF: r,
        g8: A2(
          $rtfeldman$elm_css$Css$cssFunction,
          "rgba",
          _Utils_ap(
            A2(
              $elm$core$List$map,
              $elm$core$String$fromInt,
              _List_fromArray(
                [r, g, b]
              )
            ),
            _List_fromArray(
              [
                $elm$core$String$fromFloat(alpha)
              ]
            )
          )
        )
      };
    }
  );
  var $author$project$Theme$theme = {
    bi: A4($rtfeldman$elm_css$Css$rgba, 90, 107, 255, 1),
    cZ: A4($rtfeldman$elm_css$Css$rgba, 154, 164, 255, 1),
    X: A4($rtfeldman$elm_css$Css$rgba, 217, 212, 206, 1),
    fN: A4($rtfeldman$elm_css$Css$rgba, 211, 47, 47, 1),
    at: A4($rtfeldman$elm_css$Css$rgba, 28, 29, 34, 1),
    au: A4($rtfeldman$elm_css$Css$rgba, 44, 45, 51, 1),
    Z: $rtfeldman$elm_css$Css$px(16),
    bw: $rtfeldman$elm_css$Css$px(12),
    aJ: $rtfeldman$elm_css$Css$px(11),
    en: $rtfeldman$elm_css$Css$px(20),
    eo: $rtfeldman$elm_css$Css$px(10),
    gv: A4($rtfeldman$elm_css$Css$rgba, 16, 17, 20, 0.6),
    bC: A4($rtfeldman$elm_css$Css$rgba, 247, 245, 241, 1),
    gS: A4($rtfeldman$elm_css$Css$rgba, 0, 0, 0, 0.15),
    gT: A4($rtfeldman$elm_css$Css$rgba, 154, 164, 255, 0.35),
    gU: A4($rtfeldman$elm_css$Css$rgba, 0, 0, 0, 0.25),
    aq: A4($rtfeldman$elm_css$Css$rgba, 230, 225, 220, 1),
    B: A4($rtfeldman$elm_css$Css$rgba, 92, 90, 85, 1),
    g0: A4($rtfeldman$elm_css$Css$rgba, 255, 255, 255, 0.7),
    aD: A4($rtfeldman$elm_css$Css$rgba, 27, 27, 27, 1),
    aa: A4($rtfeldman$elm_css$Css$rgba, 255, 255, 255, 1)
  };
  var $author$project$Styles$appHeader = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      ),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(16)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "gap", "12px")
    ]
  );
  var $author$project$Styles$canvasColumn = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A2($rtfeldman$elm_css$Css$property, "gap", "24px"),
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      )
    ]
  );
  var $rtfeldman$elm_css$Css$pct = A2($rtfeldman$elm_css$Css$Internal$lengthConverter, 0, "%");
  var $author$project$Styles$canvasColumnFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$minHeight(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      )
    ]
  );
  var $author$project$View$canvasColumnStyles = function(fullscreen) {
    return fullscreen ? _Utils_ap($author$project$Styles$canvasColumn, $author$project$Styles$canvasColumnFullscreen) : $author$project$Styles$canvasColumn;
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$Attribute = F3(
    function(a, b, c) {
      return { $: 0, a, b, c };
    }
  );
  var $elm$core$List$all = F2(
    function(isOkay, list) {
      return !A2(
        $elm$core$List$any,
        A2($elm$core$Basics$composeL, $elm$core$Basics$not, isOkay),
        list
      );
    }
  );
  var $rtfeldman$elm_css$Css$Structure$compactHelp = F2(
    function(declaration, _v0) {
      var keyframesByName = _v0.a;
      var declarations = _v0.b;
      switch (declaration.$) {
        case 0:
          var _v2 = declaration.a;
          var properties = _v2.c;
          return $elm$core$List$isEmpty(properties) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        case 1:
          var styleBlocks = declaration.b;
          return A2(
            $elm$core$List$all,
            function(_v3) {
              var properties2 = _v3.c;
              return $elm$core$List$isEmpty(properties2);
            },
            styleBlocks
          ) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        case 2:
          var otherDeclarations = declaration.b;
          return $elm$core$List$isEmpty(otherDeclarations) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        case 3:
          return _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        case 4:
          var properties = declaration.a;
          return $elm$core$List$isEmpty(properties) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        case 5:
          var properties = declaration.a;
          return $elm$core$List$isEmpty(properties) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        case 6:
          var record = declaration.a;
          return $elm$core$String$isEmpty(record.fO) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            A3($elm$core$Dict$insert, record.gi, record.fO, keyframesByName),
            declarations
          );
        case 7:
          var properties = declaration.a;
          return $elm$core$List$isEmpty(properties) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        case 8:
          var properties = declaration.a;
          return $elm$core$List$isEmpty(properties) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
        default:
          var tuples = declaration.a;
          return A2(
            $elm$core$List$all,
            function(_v4) {
              var properties2 = _v4.b;
              return $elm$core$List$isEmpty(properties2);
            },
            tuples
          ) ? _Utils_Tuple2(keyframesByName, declarations) : _Utils_Tuple2(
            keyframesByName,
            A2($elm$core$List$cons, declaration, declarations)
          );
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$Keyframes = function(a) {
    return { $: 6, a };
  };
  var $rtfeldman$elm_css$Css$Structure$withKeyframeDeclarations = F2(
    function(keyframesByName, compactedDeclarations) {
      return A2(
        $elm$core$List$append,
        A2(
          $elm$core$List$map,
          function(_v0) {
            var name = _v0.a;
            var decl = _v0.b;
            return $rtfeldman$elm_css$Css$Structure$Keyframes(
              { fO: decl, gi: name }
            );
          },
          $elm$core$Dict$toList(keyframesByName)
        ),
        compactedDeclarations
      );
    }
  );
  var $rtfeldman$elm_css$Css$Structure$compactDeclarations = function(declarations) {
    var _v0 = A3(
      $elm$core$List$foldr,
      $rtfeldman$elm_css$Css$Structure$compactHelp,
      _Utils_Tuple2($elm$core$Dict$empty, _List_Nil),
      declarations
    );
    var keyframesByName = _v0.a;
    var compactedDeclarations = _v0.b;
    return A2($rtfeldman$elm_css$Css$Structure$withKeyframeDeclarations, keyframesByName, compactedDeclarations);
  };
  var $rtfeldman$elm_css$Css$Structure$compactStylesheet = function(_v0) {
    var charset = _v0.d7;
    var imports = _v0.ex;
    var namespaces = _v0.eM;
    var declarations = _v0.fP;
    return {
      d7: charset,
      fP: $rtfeldman$elm_css$Css$Structure$compactDeclarations(declarations),
      ex: imports,
      eM: namespaces
    };
  };
  var $rtfeldman$elm_css$Css$Structure$Output$charsetToString = function(charset) {
    return A2(
      $elm$core$Maybe$withDefault,
      "",
      A2(
        $elm$core$Maybe$map,
        function(str) {
          return '@charset "' + (str + '"');
        },
        charset
      )
    );
  };
  var $rtfeldman$elm_css$Css$String$mapJoinHelp = F4(
    function(map, sep, strs, result) {
      mapJoinHelp:
        while (true) {
          if (!strs.b) {
            return result;
          } else {
            if (!strs.b.b) {
              var first = strs.a;
              return result + (map(first) + "");
            } else {
              var first = strs.a;
              var rest = strs.b;
              var $temp$map = map, $temp$sep = sep, $temp$strs = rest, $temp$result = result + (map(first) + (sep + ""));
              map = $temp$map;
              sep = $temp$sep;
              strs = $temp$strs;
              result = $temp$result;
              continue mapJoinHelp;
            }
          }
        }
    }
  );
  var $rtfeldman$elm_css$Css$String$mapJoin = F3(
    function(map, sep, strs) {
      return A4($rtfeldman$elm_css$Css$String$mapJoinHelp, map, sep, strs, "");
    }
  );
  var $rtfeldman$elm_css$Css$Structure$Output$mediaExpressionToString = function(expression) {
    return "(" + (expression.ej + (A2(
      $elm$core$Maybe$withDefault,
      "",
      A2(
        $elm$core$Maybe$map,
        $elm$core$Basics$append(": "),
        expression.g8
      )
    ) + ")"));
  };
  var $rtfeldman$elm_css$Css$Structure$Output$mediaTypeToString = function(mediaType) {
    switch (mediaType) {
      case 0:
        return "print";
      case 1:
        return "screen";
      default:
        return "speech";
    }
  };
  var $rtfeldman$elm_css$Css$Structure$Output$mediaQueryToString = function(mediaQuery) {
    var prefixWith = F3(
      function(str2, mediaType2, expressions2) {
        return str2 + (" " + A2(
          $elm$core$String$join,
          " and ",
          A2(
            $elm$core$List$cons,
            $rtfeldman$elm_css$Css$Structure$Output$mediaTypeToString(mediaType2),
            A2($elm$core$List$map, $rtfeldman$elm_css$Css$Structure$Output$mediaExpressionToString, expressions2)
          )
        ));
      }
    );
    switch (mediaQuery.$) {
      case 0:
        var expressions = mediaQuery.a;
        return A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$mediaExpressionToString, " and ", expressions);
      case 1:
        var mediaType = mediaQuery.a;
        var expressions = mediaQuery.b;
        return A3(prefixWith, "only", mediaType, expressions);
      case 2:
        var mediaType = mediaQuery.a;
        var expressions = mediaQuery.b;
        return A3(prefixWith, "not", mediaType, expressions);
      default:
        var str = mediaQuery.a;
        return str;
    }
  };
  var $rtfeldman$elm_css$Css$Structure$Output$importMediaQueryToString = F2(
    function(name, mediaQuery) {
      return '@import "' + (name + ($rtfeldman$elm_css$Css$Structure$Output$mediaQueryToString(mediaQuery) + '"'));
    }
  );
  var $rtfeldman$elm_css$Css$Structure$Output$importToString = function(_v0) {
    var name = _v0.a;
    var mediaQueries = _v0.b;
    return A3(
      $rtfeldman$elm_css$Css$String$mapJoin,
      $rtfeldman$elm_css$Css$Structure$Output$importMediaQueryToString(name),
      "\n",
      mediaQueries
    );
  };
  var $rtfeldman$elm_css$Css$Structure$Output$namespaceToString = function(_v0) {
    var prefix = _v0.a;
    var str = _v0.b;
    return "@namespace " + (prefix + ('"' + (str + '"')));
  };
  var $rtfeldman$elm_css$Css$Structure$Output$emitProperties = function(properties) {
    return A3(
      $rtfeldman$elm_css$Css$String$mapJoin,
      function(_v0) {
        var prop = _v0;
        return prop + ";";
      },
      "",
      properties
    );
  };
  var $elm$core$String$append = _String_append;
  var $rtfeldman$elm_css$Css$Structure$Output$pseudoElementToString = function(_v0) {
    var str = _v0;
    return "::" + str;
  };
  var $rtfeldman$elm_css$Css$Structure$Output$combinatorToString = function(combinator) {
    switch (combinator) {
      case 0:
        return "+";
      case 1:
        return "~";
      case 2:
        return ">";
      default:
        return "";
    }
  };
  var $rtfeldman$elm_css$Css$Structure$Output$repeatableSimpleSelectorToString = function(repeatableSimpleSelector) {
    switch (repeatableSimpleSelector.$) {
      case 0:
        var str = repeatableSimpleSelector.a;
        return "." + str;
      case 1:
        var str = repeatableSimpleSelector.a;
        return "#" + str;
      case 2:
        var str = repeatableSimpleSelector.a;
        return ":" + str;
      default:
        var str = repeatableSimpleSelector.a;
        return "[" + (str + "]");
    }
  };
  var $rtfeldman$elm_css$Css$Structure$Output$simpleSelectorSequenceToString = function(simpleSelectorSequence) {
    switch (simpleSelectorSequence.$) {
      case 0:
        var str = simpleSelectorSequence.a;
        var repeatableSimpleSelectors = simpleSelectorSequence.b;
        return _Utils_ap(
          str,
          A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$repeatableSimpleSelectorToString, "", repeatableSimpleSelectors)
        );
      case 1:
        var repeatableSimpleSelectors = simpleSelectorSequence.a;
        return $elm$core$List$isEmpty(repeatableSimpleSelectors) ? "*" : A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$repeatableSimpleSelectorToString, "", repeatableSimpleSelectors);
      default:
        var str = simpleSelectorSequence.a;
        var repeatableSimpleSelectors = simpleSelectorSequence.b;
        return _Utils_ap(
          str,
          A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$repeatableSimpleSelectorToString, "", repeatableSimpleSelectors)
        );
    }
  };
  var $rtfeldman$elm_css$Css$Structure$Output$selectorChainToString = function(_v0) {
    var combinator = _v0.a;
    var sequence = _v0.b;
    return $rtfeldman$elm_css$Css$Structure$Output$combinatorToString(combinator) + (" " + $rtfeldman$elm_css$Css$Structure$Output$simpleSelectorSequenceToString(sequence));
  };
  var $rtfeldman$elm_css$Css$Structure$Output$selectorToString = function(_v0) {
    var simpleSelectorSequence = _v0.a;
    var chain = _v0.b;
    var pseudoElement = _v0.c;
    var segments = A2(
      $elm$core$List$cons,
      $rtfeldman$elm_css$Css$Structure$Output$simpleSelectorSequenceToString(simpleSelectorSequence),
      A2($elm$core$List$map, $rtfeldman$elm_css$Css$Structure$Output$selectorChainToString, chain)
    );
    var pseudoElementsString = A2(
      $elm$core$Maybe$withDefault,
      "",
      A2($elm$core$Maybe$map, $rtfeldman$elm_css$Css$Structure$Output$pseudoElementToString, pseudoElement)
    );
    return A2(
      $elm$core$String$append,
      A2($elm$core$String$join, " ", segments),
      pseudoElementsString
    );
  };
  var $rtfeldman$elm_css$Css$Structure$Output$prettyPrintStyleBlock = function(_v0) {
    var firstSelector = _v0.a;
    var otherSelectors = _v0.b;
    var properties = _v0.c;
    var selectorStr = A3(
      $rtfeldman$elm_css$Css$String$mapJoin,
      $rtfeldman$elm_css$Css$Structure$Output$selectorToString,
      ",",
      A2($elm$core$List$cons, firstSelector, otherSelectors)
    );
    return selectorStr + ("{" + ($rtfeldman$elm_css$Css$Structure$Output$emitProperties(properties) + "}"));
  };
  var $rtfeldman$elm_css$Css$Structure$Output$prettyPrintDeclaration = function(decl) {
    switch (decl.$) {
      case 0:
        var styleBlock = decl.a;
        return $rtfeldman$elm_css$Css$Structure$Output$prettyPrintStyleBlock(styleBlock);
      case 1:
        var mediaQueries = decl.a;
        var styleBlocks = decl.b;
        var query = A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$mediaQueryToString, ", ", mediaQueries);
        var blocks = A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$prettyPrintStyleBlock, "\n", styleBlocks);
        return "@media " + (query + ("{" + (blocks + "}")));
      case 2:
        return "TODO";
      case 3:
        return "TODO";
      case 4:
        return "TODO";
      case 5:
        return "TODO";
      case 6:
        var name = decl.a.gi;
        var declaration = decl.a.fO;
        return "@keyframes " + (name + ("{" + (declaration + "}")));
      case 7:
        return "TODO";
      case 8:
        return "TODO";
      default:
        return "TODO";
    }
  };
  var $rtfeldman$elm_css$Css$Structure$Output$prettyPrint = function(_v0) {
    var charset = _v0.d7;
    var imports = _v0.ex;
    var namespaces = _v0.eM;
    var declarations = _v0.fP;
    return $rtfeldman$elm_css$Css$Structure$Output$charsetToString(charset) + (A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$importToString, "\n", imports) + (A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$namespaceToString, "\n", namespaces) + (A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Structure$Output$prettyPrintDeclaration, "\n", declarations) + "")));
  };
  var $rtfeldman$elm_css$Css$Structure$CounterStyle = function(a) {
    return { $: 8, a };
  };
  var $rtfeldman$elm_css$Css$Structure$FontFace = function(a) {
    return { $: 5, a };
  };
  var $rtfeldman$elm_css$Css$Structure$PageRule = function(a) {
    return { $: 4, a };
  };
  var $rtfeldman$elm_css$Css$Structure$Selector = F3(
    function(a, b, c) {
      return { $: 0, a, b, c };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$StyleBlock = F3(
    function(a, b, c) {
      return { $: 0, a, b, c };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$StyleBlockDeclaration = function(a) {
    return { $: 0, a };
  };
  var $rtfeldman$elm_css$Css$Structure$SupportsRule = F2(
    function(a, b) {
      return { $: 2, a, b };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$Viewport = function(a) {
    return { $: 7, a };
  };
  var $rtfeldman$elm_css$Css$Structure$MediaRule = F2(
    function(a, b) {
      return { $: 1, a, b };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$mapLast = F2(
    function(update, list) {
      if (!list.b) {
        return list;
      } else {
        if (!list.b.b) {
          var only = list.a;
          return _List_fromArray(
            [
              update(only)
            ]
          );
        } else {
          var first = list.a;
          var rest = list.b;
          return A2(
            $elm$core$List$cons,
            first,
            A2($rtfeldman$elm_css$Css$Structure$mapLast, update, rest)
          );
        }
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$withPropertyAppended = F2(
    function(property, _v0) {
      var firstSelector = _v0.a;
      var otherSelectors = _v0.b;
      var properties = _v0.c;
      return A3(
        $rtfeldman$elm_css$Css$Structure$StyleBlock,
        firstSelector,
        otherSelectors,
        _Utils_ap(
          properties,
          _List_fromArray(
            [property]
          )
        )
      );
    }
  );
  var $rtfeldman$elm_css$Css$Structure$appendProperty = F2(
    function(property, declarations) {
      if (!declarations.b) {
        return declarations;
      } else {
        if (!declarations.b.b) {
          switch (declarations.a.$) {
            case 0:
              var styleBlock = declarations.a.a;
              return _List_fromArray(
                [
                  $rtfeldman$elm_css$Css$Structure$StyleBlockDeclaration(
                    A2($rtfeldman$elm_css$Css$Structure$withPropertyAppended, property, styleBlock)
                  )
                ]
              );
            case 1:
              var _v1 = declarations.a;
              var mediaQueries = _v1.a;
              var styleBlocks = _v1.b;
              return _List_fromArray(
                [
                  A2(
                    $rtfeldman$elm_css$Css$Structure$MediaRule,
                    mediaQueries,
                    A2(
                      $rtfeldman$elm_css$Css$Structure$mapLast,
                      $rtfeldman$elm_css$Css$Structure$withPropertyAppended(property),
                      styleBlocks
                    )
                  )
                ]
              );
            default:
              return declarations;
          }
        } else {
          var first = declarations.a;
          var rest = declarations.b;
          return A2(
            $elm$core$List$cons,
            first,
            A2($rtfeldman$elm_css$Css$Structure$appendProperty, property, rest)
          );
        }
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$appendToLastSelector = F2(
    function(f, styleBlock) {
      if (!styleBlock.b.b) {
        var only = styleBlock.a;
        var properties = styleBlock.c;
        return _List_fromArray(
          [
            A3($rtfeldman$elm_css$Css$Structure$StyleBlock, only, _List_Nil, properties),
            A3(
              $rtfeldman$elm_css$Css$Structure$StyleBlock,
              f(only),
              _List_Nil,
              _List_Nil
            )
          ]
        );
      } else {
        var first = styleBlock.a;
        var rest = styleBlock.b;
        var properties = styleBlock.c;
        var newRest = A2($elm$core$List$map, f, rest);
        var newFirst = f(first);
        return _List_fromArray(
          [
            A3($rtfeldman$elm_css$Css$Structure$StyleBlock, first, rest, properties),
            A3($rtfeldman$elm_css$Css$Structure$StyleBlock, newFirst, newRest, _List_Nil)
          ]
        );
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$applyPseudoElement = F2(
    function(pseudo, _v0) {
      var sequence = _v0.a;
      var selectors = _v0.b;
      return A3(
        $rtfeldman$elm_css$Css$Structure$Selector,
        sequence,
        selectors,
        $elm$core$Maybe$Just(pseudo)
      );
    }
  );
  var $rtfeldman$elm_css$Css$Structure$appendPseudoElementToLastSelector = F2(
    function(pseudo, styleBlock) {
      return A2(
        $rtfeldman$elm_css$Css$Structure$appendToLastSelector,
        $rtfeldman$elm_css$Css$Structure$applyPseudoElement(pseudo),
        styleBlock
      );
    }
  );
  var $rtfeldman$elm_css$Css$Structure$CustomSelector = F2(
    function(a, b) {
      return { $: 2, a, b };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$TypeSelectorSequence = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$UniversalSelectorSequence = function(a) {
    return { $: 1, a };
  };
  var $rtfeldman$elm_css$Css$Structure$appendRepeatable = F2(
    function(selector, sequence) {
      switch (sequence.$) {
        case 0:
          var typeSelector = sequence.a;
          var list = sequence.b;
          return A2(
            $rtfeldman$elm_css$Css$Structure$TypeSelectorSequence,
            typeSelector,
            _Utils_ap(
              list,
              _List_fromArray(
                [selector]
              )
            )
          );
        case 1:
          var list = sequence.a;
          return $rtfeldman$elm_css$Css$Structure$UniversalSelectorSequence(
            _Utils_ap(
              list,
              _List_fromArray(
                [selector]
              )
            )
          );
        default:
          var str = sequence.a;
          var list = sequence.b;
          return A2(
            $rtfeldman$elm_css$Css$Structure$CustomSelector,
            str,
            _Utils_ap(
              list,
              _List_fromArray(
                [selector]
              )
            )
          );
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$appendRepeatableWithCombinator = F2(
    function(selector, list) {
      if (!list.b) {
        return _List_Nil;
      } else {
        if (!list.b.b) {
          var _v1 = list.a;
          var combinator = _v1.a;
          var sequence = _v1.b;
          return _List_fromArray(
            [
              _Utils_Tuple2(
                combinator,
                A2($rtfeldman$elm_css$Css$Structure$appendRepeatable, selector, sequence)
              )
            ]
          );
        } else {
          var first = list.a;
          var rest = list.b;
          return A2(
            $elm$core$List$cons,
            first,
            A2($rtfeldman$elm_css$Css$Structure$appendRepeatableWithCombinator, selector, rest)
          );
        }
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$appendRepeatableSelector = F2(
    function(repeatableSimpleSelector, selector) {
      if (!selector.b.b) {
        var sequence = selector.a;
        var pseudoElement = selector.c;
        return A3(
          $rtfeldman$elm_css$Css$Structure$Selector,
          A2($rtfeldman$elm_css$Css$Structure$appendRepeatable, repeatableSimpleSelector, sequence),
          _List_Nil,
          pseudoElement
        );
      } else {
        var firstSelector = selector.a;
        var tuples = selector.b;
        var pseudoElement = selector.c;
        return A3(
          $rtfeldman$elm_css$Css$Structure$Selector,
          firstSelector,
          A2($rtfeldman$elm_css$Css$Structure$appendRepeatableWithCombinator, repeatableSimpleSelector, tuples),
          pseudoElement
        );
      }
    }
  );
  var $rtfeldman$elm_css$Css$Structure$appendRepeatableToLastSelector = F2(
    function(selector, styleBlock) {
      return A2(
        $rtfeldman$elm_css$Css$Structure$appendToLastSelector,
        $rtfeldman$elm_css$Css$Structure$appendRepeatableSelector(selector),
        styleBlock
      );
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$collectSelectors = function(declarations) {
    collectSelectors:
      while (true) {
        if (!declarations.b) {
          return _List_Nil;
        } else {
          if (!declarations.a.$) {
            var _v1 = declarations.a.a;
            var firstSelector = _v1.a;
            var otherSelectors = _v1.b;
            var rest = declarations.b;
            return _Utils_ap(
              A2($elm$core$List$cons, firstSelector, otherSelectors),
              $rtfeldman$elm_css$Css$Preprocess$Resolve$collectSelectors(rest)
            );
          } else {
            var rest = declarations.b;
            var $temp$declarations = rest;
            declarations = $temp$declarations;
            continue collectSelectors;
          }
        }
      }
  };
  var $rtfeldman$elm_css$Css$Structure$DocumentRule = F5(
    function(a, b, c, d, e) {
      return { $: 3, a, b, c, d, e };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$concatMapLastStyleBlock = F2(
    function(update, declarations) {
      _v0$12:
        while (true) {
          if (!declarations.b) {
            return declarations;
          } else {
            if (!declarations.b.b) {
              switch (declarations.a.$) {
                case 0:
                  var styleBlock = declarations.a.a;
                  return A2(
                    $elm$core$List$map,
                    $rtfeldman$elm_css$Css$Structure$StyleBlockDeclaration,
                    update(styleBlock)
                  );
                case 1:
                  if (declarations.a.b.b) {
                    if (!declarations.a.b.b.b) {
                      var _v1 = declarations.a;
                      var mediaQueries = _v1.a;
                      var _v2 = _v1.b;
                      var styleBlock = _v2.a;
                      return _List_fromArray(
                        [
                          A2(
                            $rtfeldman$elm_css$Css$Structure$MediaRule,
                            mediaQueries,
                            update(styleBlock)
                          )
                        ]
                      );
                    } else {
                      var _v3 = declarations.a;
                      var mediaQueries = _v3.a;
                      var _v4 = _v3.b;
                      var first = _v4.a;
                      var rest = _v4.b;
                      var _v5 = A2(
                        $rtfeldman$elm_css$Css$Structure$concatMapLastStyleBlock,
                        update,
                        _List_fromArray(
                          [
                            A2($rtfeldman$elm_css$Css$Structure$MediaRule, mediaQueries, rest)
                          ]
                        )
                      );
                      if (_v5.b && _v5.a.$ === 1 && !_v5.b.b) {
                        var _v6 = _v5.a;
                        var newMediaQueries = _v6.a;
                        var newStyleBlocks = _v6.b;
                        return _List_fromArray(
                          [
                            A2(
                              $rtfeldman$elm_css$Css$Structure$MediaRule,
                              newMediaQueries,
                              A2($elm$core$List$cons, first, newStyleBlocks)
                            )
                          ]
                        );
                      } else {
                        var newDeclarations = _v5;
                        return newDeclarations;
                      }
                    }
                  } else {
                    break _v0$12;
                  }
                case 2:
                  var _v7 = declarations.a;
                  var str = _v7.a;
                  var nestedDeclarations = _v7.b;
                  return _List_fromArray(
                    [
                      A2(
                        $rtfeldman$elm_css$Css$Structure$SupportsRule,
                        str,
                        A2($rtfeldman$elm_css$Css$Structure$concatMapLastStyleBlock, update, nestedDeclarations)
                      )
                    ]
                  );
                case 3:
                  var _v8 = declarations.a;
                  var str1 = _v8.a;
                  var str2 = _v8.b;
                  var str3 = _v8.c;
                  var str4 = _v8.d;
                  var styleBlock = _v8.e;
                  return A2(
                    $elm$core$List$map,
                    A4($rtfeldman$elm_css$Css$Structure$DocumentRule, str1, str2, str3, str4),
                    update(styleBlock)
                  );
                case 4:
                  return declarations;
                case 5:
                  return declarations;
                case 6:
                  return declarations;
                case 7:
                  return declarations;
                case 8:
                  return declarations;
                default:
                  return declarations;
              }
            } else {
              break _v0$12;
            }
          }
        }
      var first = declarations.a;
      var rest = declarations.b;
      return A2(
        $elm$core$List$cons,
        first,
        A2($rtfeldman$elm_css$Css$Structure$concatMapLastStyleBlock, update, rest)
      );
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$last = function(list) {
    last:
      while (true) {
        if (!list.b) {
          return $elm$core$Maybe$Nothing;
        } else {
          if (!list.b.b) {
            var singleton = list.a;
            return $elm$core$Maybe$Just(singleton);
          } else {
            var rest = list.b;
            var $temp$list = rest;
            list = $temp$list;
            continue last;
          }
        }
      }
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$lastDeclaration = function(declarations) {
    lastDeclaration:
      while (true) {
        if (!declarations.b) {
          return $elm$core$Maybe$Nothing;
        } else {
          if (!declarations.b.b) {
            var x = declarations.a;
            return $elm$core$Maybe$Just(
              _List_fromArray(
                [x]
              )
            );
          } else {
            var xs = declarations.b;
            var $temp$declarations = xs;
            declarations = $temp$declarations;
            continue lastDeclaration;
          }
        }
      }
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$oneOf = function(maybes) {
    oneOf:
      while (true) {
        if (!maybes.b) {
          return $elm$core$Maybe$Nothing;
        } else {
          var maybe = maybes.a;
          var rest = maybes.b;
          if (maybe.$ === 1) {
            var $temp$maybes = rest;
            maybes = $temp$maybes;
            continue oneOf;
          } else {
            return maybe;
          }
        }
      }
  };
  var $rtfeldman$elm_css$Css$Structure$FontFeatureValues = function(a) {
    return { $: 9, a };
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$resolveFontFeatureValues = function(tuples) {
    var expandTuples = function(tuplesToExpand) {
      if (!tuplesToExpand.b) {
        return _List_Nil;
      } else {
        var properties = tuplesToExpand.a;
        var rest = tuplesToExpand.b;
        return A2(
          $elm$core$List$cons,
          properties,
          expandTuples(rest)
        );
      }
    };
    var newTuples = expandTuples(tuples);
    return _List_fromArray(
      [
        $rtfeldman$elm_css$Css$Structure$FontFeatureValues(newTuples)
      ]
    );
  };
  var $rtfeldman$elm_css$Css$Structure$styleBlockToMediaRule = F2(
    function(mediaQueries, declaration) {
      if (!declaration.$) {
        var styleBlock = declaration.a;
        return A2(
          $rtfeldman$elm_css$Css$Structure$MediaRule,
          mediaQueries,
          _List_fromArray(
            [styleBlock]
          )
        );
      } else {
        return declaration;
      }
    }
  );
  var $elm$core$List$tail = function(list) {
    if (list.b) {
      var x = list.a;
      var xs = list.b;
      return $elm$core$Maybe$Just(xs);
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $elm$core$List$takeReverse = F3(
    function(n, list, kept) {
      takeReverse:
        while (true) {
          if (n <= 0) {
            return kept;
          } else {
            if (!list.b) {
              return kept;
            } else {
              var x = list.a;
              var xs = list.b;
              var $temp$n = n - 1, $temp$list = xs, $temp$kept = A2($elm$core$List$cons, x, kept);
              n = $temp$n;
              list = $temp$list;
              kept = $temp$kept;
              continue takeReverse;
            }
          }
        }
    }
  );
  var $elm$core$List$takeTailRec = F2(
    function(n, list) {
      return $elm$core$List$reverse(
        A3($elm$core$List$takeReverse, n, list, _List_Nil)
      );
    }
  );
  var $elm$core$List$takeFast = F3(
    function(ctr, n, list) {
      if (n <= 0) {
        return _List_Nil;
      } else {
        var _v0 = _Utils_Tuple2(n, list);
        _v0$1:
          while (true) {
            _v0$5:
              while (true) {
                if (!_v0.b.b) {
                  return list;
                } else {
                  if (_v0.b.b.b) {
                    switch (_v0.a) {
                      case 1:
                        break _v0$1;
                      case 2:
                        var _v2 = _v0.b;
                        var x = _v2.a;
                        var _v3 = _v2.b;
                        var y = _v3.a;
                        return _List_fromArray(
                          [x, y]
                        );
                      case 3:
                        if (_v0.b.b.b.b) {
                          var _v4 = _v0.b;
                          var x = _v4.a;
                          var _v5 = _v4.b;
                          var y = _v5.a;
                          var _v6 = _v5.b;
                          var z = _v6.a;
                          return _List_fromArray(
                            [x, y, z]
                          );
                        } else {
                          break _v0$5;
                        }
                      default:
                        if (_v0.b.b.b.b && _v0.b.b.b.b.b) {
                          var _v7 = _v0.b;
                          var x = _v7.a;
                          var _v8 = _v7.b;
                          var y = _v8.a;
                          var _v9 = _v8.b;
                          var z = _v9.a;
                          var _v10 = _v9.b;
                          var w = _v10.a;
                          var tl = _v10.b;
                          return ctr > 1e3 ? A2(
                            $elm$core$List$cons,
                            x,
                            A2(
                              $elm$core$List$cons,
                              y,
                              A2(
                                $elm$core$List$cons,
                                z,
                                A2(
                                  $elm$core$List$cons,
                                  w,
                                  A2($elm$core$List$takeTailRec, n - 4, tl)
                                )
                              )
                            )
                          ) : A2(
                            $elm$core$List$cons,
                            x,
                            A2(
                              $elm$core$List$cons,
                              y,
                              A2(
                                $elm$core$List$cons,
                                z,
                                A2(
                                  $elm$core$List$cons,
                                  w,
                                  A3($elm$core$List$takeFast, ctr + 1, n - 4, tl)
                                )
                              )
                            )
                          );
                        } else {
                          break _v0$5;
                        }
                    }
                  } else {
                    if (_v0.a === 1) {
                      break _v0$1;
                    } else {
                      break _v0$5;
                    }
                  }
                }
              }
            return list;
          }
        var _v1 = _v0.b;
        var x = _v1.a;
        return _List_fromArray(
          [x]
        );
      }
    }
  );
  var $elm$core$List$take = F2(
    function(n, list) {
      return A3($elm$core$List$takeFast, 0, n, list);
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$toDocumentRule = F5(
    function(str1, str2, str3, str4, declaration) {
      if (!declaration.$) {
        var structureStyleBlock = declaration.a;
        return A5($rtfeldman$elm_css$Css$Structure$DocumentRule, str1, str2, str3, str4, structureStyleBlock);
      } else {
        return declaration;
      }
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$toMediaRule = F2(
    function(mediaQueries, declaration) {
      switch (declaration.$) {
        case 0:
          var structureStyleBlock = declaration.a;
          return A2(
            $rtfeldman$elm_css$Css$Structure$MediaRule,
            mediaQueries,
            _List_fromArray(
              [structureStyleBlock]
            )
          );
        case 1:
          var newMediaQueries = declaration.a;
          var structureStyleBlocks = declaration.b;
          return A2(
            $rtfeldman$elm_css$Css$Structure$MediaRule,
            _Utils_ap(mediaQueries, newMediaQueries),
            structureStyleBlocks
          );
        case 2:
          var str = declaration.a;
          var declarations = declaration.b;
          return A2(
            $rtfeldman$elm_css$Css$Structure$SupportsRule,
            str,
            A2(
              $elm$core$List$map,
              $rtfeldman$elm_css$Css$Preprocess$Resolve$toMediaRule(mediaQueries),
              declarations
            )
          );
        case 3:
          var str1 = declaration.a;
          var str2 = declaration.b;
          var str3 = declaration.c;
          var str4 = declaration.d;
          var structureStyleBlock = declaration.e;
          return A5($rtfeldman$elm_css$Css$Structure$DocumentRule, str1, str2, str3, str4, structureStyleBlock);
        case 4:
          return declaration;
        case 5:
          return declaration;
        case 6:
          return declaration;
        case 7:
          return declaration;
        case 8:
          return declaration;
        default:
          return declaration;
      }
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$unwrapSnippet = function(_v0) {
    var declarations = _v0;
    return declarations;
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$applyNestedStylesToLast = F4(
    function(nestedStyles, rest, f, declarations) {
      var withoutParent = function(decls) {
        return A2(
          $elm$core$Maybe$withDefault,
          _List_Nil,
          $elm$core$List$tail(decls)
        );
      };
      var nextResult = A2(
        $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles,
        rest,
        A2(
          $elm$core$Maybe$withDefault,
          _List_Nil,
          $rtfeldman$elm_css$Css$Preprocess$Resolve$lastDeclaration(declarations)
        )
      );
      var newDeclarations = (function() {
        var _v14 = _Utils_Tuple2(
          $elm$core$List$head(nextResult),
          $rtfeldman$elm_css$Css$Preprocess$Resolve$last(declarations)
        );
        if (!_v14.a.$ && !_v14.b.$) {
          var nextResultParent = _v14.a.a;
          var originalParent = _v14.b.a;
          return _Utils_ap(
            A2(
              $elm$core$List$take,
              $elm$core$List$length(declarations) - 1,
              declarations
            ),
            _List_fromArray(
              [
                !_Utils_eq(originalParent, nextResultParent) ? nextResultParent : originalParent
              ]
            )
          );
        } else {
          return declarations;
        }
      })();
      var insertStylesToNestedDecl = function(lastDecl) {
        return $elm$core$List$concat(
          A2(
            $rtfeldman$elm_css$Css$Structure$mapLast,
            $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles(nestedStyles),
            A2(
              $elm$core$List$map,
              $elm$core$List$singleton,
              A2($rtfeldman$elm_css$Css$Structure$concatMapLastStyleBlock, f, lastDecl)
            )
          )
        );
      };
      var initialResult = A2(
        $elm$core$Maybe$withDefault,
        _List_Nil,
        A2(
          $elm$core$Maybe$map,
          insertStylesToNestedDecl,
          $rtfeldman$elm_css$Css$Preprocess$Resolve$lastDeclaration(declarations)
        )
      );
      return _Utils_ap(
        newDeclarations,
        _Utils_ap(
          withoutParent(initialResult),
          withoutParent(nextResult)
        )
      );
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles = F2(
    function(styles, declarations) {
      if (!styles.b) {
        return declarations;
      } else {
        switch (styles.a.$) {
          case 0:
            var property = styles.a.a;
            var rest = styles.b;
            return A2(
              $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles,
              rest,
              A2($rtfeldman$elm_css$Css$Structure$appendProperty, property, declarations)
            );
          case 1:
            var _v4 = styles.a;
            var selector = _v4.a;
            var nestedStyles = _v4.b;
            var rest = styles.b;
            return A4(
              $rtfeldman$elm_css$Css$Preprocess$Resolve$applyNestedStylesToLast,
              nestedStyles,
              rest,
              $rtfeldman$elm_css$Css$Structure$appendRepeatableToLastSelector(selector),
              declarations
            );
          case 2:
            var _v5 = styles.a;
            var selectorCombinator = _v5.a;
            var snippets = _v5.b;
            var rest = styles.b;
            var chain = F2(
              function(_v9, _v10) {
                var originalSequence = _v9.a;
                var originalTuples = _v9.b;
                var originalPseudoElement = _v9.c;
                var newSequence = _v10.a;
                var newTuples = _v10.b;
                var newPseudoElement = _v10.c;
                return A3(
                  $rtfeldman$elm_css$Css$Structure$Selector,
                  originalSequence,
                  _Utils_ap(
                    originalTuples,
                    A2(
                      $elm$core$List$cons,
                      _Utils_Tuple2(selectorCombinator, newSequence),
                      newTuples
                    )
                  ),
                  $rtfeldman$elm_css$Css$Preprocess$Resolve$oneOf(
                    _List_fromArray(
                      [newPseudoElement, originalPseudoElement]
                    )
                  )
                );
              }
            );
            var expandDeclaration = function(declaration) {
              switch (declaration.$) {
                case 0:
                  var _v7 = declaration.a;
                  var firstSelector = _v7.a;
                  var otherSelectors = _v7.b;
                  var nestedStyles2 = _v7.c;
                  var newSelectors = A2(
                    $elm$core$List$concatMap,
                    function(originalSelector) {
                      return A2(
                        $elm$core$List$map,
                        chain(originalSelector),
                        A2($elm$core$List$cons, firstSelector, otherSelectors)
                      );
                    },
                    $rtfeldman$elm_css$Css$Preprocess$Resolve$collectSelectors(declarations)
                  );
                  var newDeclarations2 = (function() {
                    if (!newSelectors.b) {
                      return _List_Nil;
                    } else {
                      var first = newSelectors.a;
                      var remainder = newSelectors.b;
                      return _List_fromArray(
                        [
                          $rtfeldman$elm_css$Css$Structure$StyleBlockDeclaration(
                            A3($rtfeldman$elm_css$Css$Structure$StyleBlock, first, remainder, _List_Nil)
                          )
                        ]
                      );
                    }
                  })();
                  return A2($rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles, nestedStyles2, newDeclarations2);
                case 1:
                  var mediaQueries2 = declaration.a;
                  var styleBlocks = declaration.b;
                  return A2($rtfeldman$elm_css$Css$Preprocess$Resolve$resolveMediaRule, mediaQueries2, styleBlocks);
                case 2:
                  var str2 = declaration.a;
                  var otherSnippets = declaration.b;
                  return A2($rtfeldman$elm_css$Css$Preprocess$Resolve$resolveSupportsRule, str2, otherSnippets);
                case 3:
                  var str1 = declaration.a;
                  var str22 = declaration.b;
                  var str3 = declaration.c;
                  var str4 = declaration.d;
                  var styleBlock = declaration.e;
                  return A2(
                    $elm$core$List$map,
                    A4($rtfeldman$elm_css$Css$Preprocess$Resolve$toDocumentRule, str1, str22, str3, str4),
                    $rtfeldman$elm_css$Css$Preprocess$Resolve$expandStyleBlock(styleBlock)
                  );
                case 4:
                  var properties = declaration.a;
                  return _List_fromArray(
                    [
                      $rtfeldman$elm_css$Css$Structure$PageRule(properties)
                    ]
                  );
                case 5:
                  var properties = declaration.a;
                  return _List_fromArray(
                    [
                      $rtfeldman$elm_css$Css$Structure$FontFace(properties)
                    ]
                  );
                case 6:
                  var properties = declaration.a;
                  return _List_fromArray(
                    [
                      $rtfeldman$elm_css$Css$Structure$Viewport(properties)
                    ]
                  );
                case 7:
                  var properties = declaration.a;
                  return _List_fromArray(
                    [
                      $rtfeldman$elm_css$Css$Structure$CounterStyle(properties)
                    ]
                  );
                default:
                  var tuples = declaration.a;
                  return $rtfeldman$elm_css$Css$Preprocess$Resolve$resolveFontFeatureValues(tuples);
              }
            };
            return $elm$core$List$concat(
              _Utils_ap(
                _List_fromArray(
                  [
                    A2($rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles, rest, declarations)
                  ]
                ),
                A2(
                  $elm$core$List$map,
                  expandDeclaration,
                  A2($elm$core$List$concatMap, $rtfeldman$elm_css$Css$Preprocess$unwrapSnippet, snippets)
                )
              )
            );
          case 3:
            var _v11 = styles.a;
            var pseudoElement = _v11.a;
            var nestedStyles = _v11.b;
            var rest = styles.b;
            return A4(
              $rtfeldman$elm_css$Css$Preprocess$Resolve$applyNestedStylesToLast,
              nestedStyles,
              rest,
              $rtfeldman$elm_css$Css$Structure$appendPseudoElementToLastSelector(pseudoElement),
              declarations
            );
          case 5:
            var str = styles.a.a;
            var rest = styles.b;
            var name = $rtfeldman$elm_css$Hash$fromString(str);
            var newProperty = "animation-name:" + name;
            var newDeclarations = A2(
              $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles,
              rest,
              A2($rtfeldman$elm_css$Css$Structure$appendProperty, newProperty, declarations)
            );
            return A2(
              $elm$core$List$append,
              newDeclarations,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Css$Structure$Keyframes(
                    { fO: str, gi: name }
                  )
                ]
              )
            );
          case 4:
            var _v12 = styles.a;
            var mediaQueries = _v12.a;
            var nestedStyles = _v12.b;
            var rest = styles.b;
            var extraDeclarations = (function() {
              var _v13 = $rtfeldman$elm_css$Css$Preprocess$Resolve$collectSelectors(declarations);
              if (!_v13.b) {
                return _List_Nil;
              } else {
                var firstSelector = _v13.a;
                var otherSelectors = _v13.b;
                return A2(
                  $elm$core$List$map,
                  $rtfeldman$elm_css$Css$Structure$styleBlockToMediaRule(mediaQueries),
                  A2(
                    $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles,
                    nestedStyles,
                    $elm$core$List$singleton(
                      $rtfeldman$elm_css$Css$Structure$StyleBlockDeclaration(
                        A3($rtfeldman$elm_css$Css$Structure$StyleBlock, firstSelector, otherSelectors, _List_Nil)
                      )
                    )
                  )
                );
              }
            })();
            return _Utils_ap(
              A2($rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles, rest, declarations),
              extraDeclarations
            );
          default:
            var otherStyles = styles.a.a;
            var rest = styles.b;
            return A2(
              $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles,
              _Utils_ap(otherStyles, rest),
              declarations
            );
        }
      }
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$expandStyleBlock = function(_v2) {
    var firstSelector = _v2.a;
    var otherSelectors = _v2.b;
    var styles = _v2.c;
    return A2(
      $rtfeldman$elm_css$Css$Preprocess$Resolve$applyStyles,
      styles,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Css$Structure$StyleBlockDeclaration(
            A3($rtfeldman$elm_css$Css$Structure$StyleBlock, firstSelector, otherSelectors, _List_Nil)
          )
        ]
      )
    );
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$extract = function(snippetDeclarations) {
    if (!snippetDeclarations.b) {
      return _List_Nil;
    } else {
      var first = snippetDeclarations.a;
      var rest = snippetDeclarations.b;
      return _Utils_ap(
        $rtfeldman$elm_css$Css$Preprocess$Resolve$toDeclarations(first),
        $rtfeldman$elm_css$Css$Preprocess$Resolve$extract(rest)
      );
    }
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$resolveMediaRule = F2(
    function(mediaQueries, styleBlocks) {
      var handleStyleBlock = function(styleBlock) {
        return A2(
          $elm$core$List$map,
          $rtfeldman$elm_css$Css$Preprocess$Resolve$toMediaRule(mediaQueries),
          $rtfeldman$elm_css$Css$Preprocess$Resolve$expandStyleBlock(styleBlock)
        );
      };
      return A2($elm$core$List$concatMap, handleStyleBlock, styleBlocks);
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$resolveSupportsRule = F2(
    function(str, snippets) {
      var declarations = $rtfeldman$elm_css$Css$Preprocess$Resolve$extract(
        A2($elm$core$List$concatMap, $rtfeldman$elm_css$Css$Preprocess$unwrapSnippet, snippets)
      );
      return _List_fromArray(
        [
          A2($rtfeldman$elm_css$Css$Structure$SupportsRule, str, declarations)
        ]
      );
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$toDeclarations = function(snippetDeclaration) {
    switch (snippetDeclaration.$) {
      case 0:
        var styleBlock = snippetDeclaration.a;
        return $rtfeldman$elm_css$Css$Preprocess$Resolve$expandStyleBlock(styleBlock);
      case 1:
        var mediaQueries = snippetDeclaration.a;
        var styleBlocks = snippetDeclaration.b;
        return A2($rtfeldman$elm_css$Css$Preprocess$Resolve$resolveMediaRule, mediaQueries, styleBlocks);
      case 2:
        var str = snippetDeclaration.a;
        var snippets = snippetDeclaration.b;
        return A2($rtfeldman$elm_css$Css$Preprocess$Resolve$resolveSupportsRule, str, snippets);
      case 3:
        var str1 = snippetDeclaration.a;
        var str2 = snippetDeclaration.b;
        var str3 = snippetDeclaration.c;
        var str4 = snippetDeclaration.d;
        var styleBlock = snippetDeclaration.e;
        return A2(
          $elm$core$List$map,
          A4($rtfeldman$elm_css$Css$Preprocess$Resolve$toDocumentRule, str1, str2, str3, str4),
          $rtfeldman$elm_css$Css$Preprocess$Resolve$expandStyleBlock(styleBlock)
        );
      case 4:
        var properties = snippetDeclaration.a;
        return _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Structure$PageRule(properties)
          ]
        );
      case 5:
        var properties = snippetDeclaration.a;
        return _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Structure$FontFace(properties)
          ]
        );
      case 6:
        var properties = snippetDeclaration.a;
        return _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Structure$Viewport(properties)
          ]
        );
      case 7:
        var properties = snippetDeclaration.a;
        return _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Structure$CounterStyle(properties)
          ]
        );
      default:
        var tuples = snippetDeclaration.a;
        return $rtfeldman$elm_css$Css$Preprocess$Resolve$resolveFontFeatureValues(tuples);
    }
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$toStructure = function(_v0) {
    var charset = _v0.d7;
    var imports = _v0.ex;
    var namespaces = _v0.eM;
    var snippets = _v0.fe;
    var declarations = $rtfeldman$elm_css$Css$Preprocess$Resolve$extract(
      A2($elm$core$List$concatMap, $rtfeldman$elm_css$Css$Preprocess$unwrapSnippet, snippets)
    );
    return { d7: charset, fP: declarations, ex: imports, eM: namespaces };
  };
  var $rtfeldman$elm_css$Css$Preprocess$Resolve$compile = function(sheet) {
    return $rtfeldman$elm_css$Css$Structure$Output$prettyPrint(
      $rtfeldman$elm_css$Css$Structure$compactStylesheet(
        $rtfeldman$elm_css$Css$Preprocess$Resolve$toStructure(sheet)
      )
    );
  };
  var $rtfeldman$elm_css$Css$Preprocess$StyleBlock = F3(
    function(a, b, c) {
      return { $: 0, a, b, c };
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$StyleBlockDeclaration = function(a) {
    return { $: 0, a };
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$makeSnippet = F2(
    function(styles, sequence) {
      var selector = A3($rtfeldman$elm_css$Css$Structure$Selector, sequence, _List_Nil, $elm$core$Maybe$Nothing);
      return _List_fromArray(
        [
          $rtfeldman$elm_css$Css$Preprocess$StyleBlockDeclaration(
            A3($rtfeldman$elm_css$Css$Preprocess$StyleBlock, selector, _List_Nil, styles)
          )
        ]
      );
    }
  );
  var $rtfeldman$elm_css$Css$Preprocess$stylesheet = function(snippets) {
    return { d7: $elm$core$Maybe$Nothing, ex: _List_Nil, eM: _List_Nil, fe: snippets };
  };
  var $rtfeldman$elm_css$Css$Structure$ClassSelector = function(a) {
    return { $: 0, a };
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$templateSelector = $rtfeldman$elm_css$Css$Structure$UniversalSelectorSequence(
    _List_fromArray(
      [
        $rtfeldman$elm_css$Css$Structure$ClassSelector($rtfeldman$elm_css$VirtualDom$Styled$classnameStandin)
      ]
    )
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$getCssTemplate = function(styles) {
    if (!styles.b) {
      return "";
    } else {
      var otherwise = styles;
      return $rtfeldman$elm_css$Css$Preprocess$Resolve$compile(
        $rtfeldman$elm_css$Css$Preprocess$stylesheet(
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$VirtualDom$Styled$makeSnippet, styles, $rtfeldman$elm_css$VirtualDom$Styled$templateSelector)
            ]
          )
        )
      );
    }
  };
  var $rtfeldman$elm_css$Html$Styled$Internal$css = function(styles) {
    var cssTemplate = $rtfeldman$elm_css$VirtualDom$Styled$getCssTemplate(styles);
    var classProperty = A2($elm$virtual_dom$VirtualDom$attribute, "", "");
    return A3($rtfeldman$elm_css$VirtualDom$Styled$Attribute, classProperty, true, cssTemplate);
  };
  var $rtfeldman$elm_css$Html$Styled$Attributes$css = $rtfeldman$elm_css$Html$Styled$Internal$css;
  var $rtfeldman$elm_css$VirtualDom$Styled$Node = F3(
    function(a, b, c) {
      return { $: 0, a, b, c };
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$node = $rtfeldman$elm_css$VirtualDom$Styled$Node;
  var $rtfeldman$elm_css$Html$Styled$node = $rtfeldman$elm_css$VirtualDom$Styled$node;
  var $rtfeldman$elm_css$Html$Styled$div = $rtfeldman$elm_css$Html$Styled$node("div");
  var $rtfeldman$elm_css$Css$backgroundColor = function(c) {
    return A2($rtfeldman$elm_css$Css$property, "background-color", c.g8);
  };
  var $rtfeldman$elm_css$Css$Global$typeSelector = F2(
    function(selectorStr, styles) {
      var sequence = A2($rtfeldman$elm_css$Css$Structure$TypeSelectorSequence, selectorStr, _List_Nil);
      var sel = A3($rtfeldman$elm_css$Css$Structure$Selector, sequence, _List_Nil, $elm$core$Maybe$Nothing);
      return _List_fromArray(
        [
          $rtfeldman$elm_css$Css$Preprocess$StyleBlockDeclaration(
            A3($rtfeldman$elm_css$Css$Preprocess$StyleBlock, sel, _List_Nil, styles)
          )
        ]
      );
    }
  );
  var $rtfeldman$elm_css$Css$Global$body = $rtfeldman$elm_css$Css$Global$typeSelector("body");
  var $rtfeldman$elm_css$Css$color = function(c) {
    return A2($rtfeldman$elm_css$Css$property, "color", c.g8);
  };
  var $rtfeldman$elm_css$Css$Global$everything = function(styles) {
    return A2(
      $rtfeldman$elm_css$VirtualDom$Styled$makeSnippet,
      styles,
      $rtfeldman$elm_css$Css$Structure$UniversalSelectorSequence(_List_Nil)
    );
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$Unstyled = function(a) {
    return { $: 4, a };
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$unstyledNode = $rtfeldman$elm_css$VirtualDom$Styled$Unstyled;
  var $rtfeldman$elm_css$Css$Global$global = function(snippets) {
    return $rtfeldman$elm_css$VirtualDom$Styled$unstyledNode(
      A3(
        $elm$virtual_dom$VirtualDom$node,
        "span",
        _List_fromArray(
          [
            A2($elm$virtual_dom$VirtualDom$attribute, "style", "display: none;"),
            A2($elm$virtual_dom$VirtualDom$attribute, "class", "elm-css-style-wrapper")
          ]
        ),
        $elm$core$List$singleton(
          A3(
            $elm$virtual_dom$VirtualDom$node,
            "style",
            _List_Nil,
            $elm$core$List$singleton(
              $elm$virtual_dom$VirtualDom$text(
                $rtfeldman$elm_css$Css$Preprocess$Resolve$compile(
                  $rtfeldman$elm_css$Css$Preprocess$stylesheet(snippets)
                )
              )
            )
          )
        )
      )
    );
  };
  var $rtfeldman$elm_css$Css$margin = $rtfeldman$elm_css$Css$prop1("margin");
  var $rtfeldman$elm_css$Css$Global$selector = F2(
    function(selectorStr, styles) {
      return A2(
        $rtfeldman$elm_css$VirtualDom$Styled$makeSnippet,
        styles,
        A2($rtfeldman$elm_css$Css$Structure$CustomSelector, selectorStr, _List_Nil)
      );
    }
  );
  var $author$project$Styles$globalStyles = $rtfeldman$elm_css$Css$Global$global(
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Css$Global$selector,
          ":root",
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$Css$property, "color-scheme", "light")
            ]
          )
        ),
        $rtfeldman$elm_css$Css$Global$everything(
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$Css$property, "box-sizing", "border-box")
            ]
          )
        ),
        $rtfeldman$elm_css$Css$Global$body(
          _List_fromArray(
            [
              $rtfeldman$elm_css$Css$margin(
                $rtfeldman$elm_css$Css$px(0)
              ),
              A2($rtfeldman$elm_css$Css$property, "font-family", '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif'),
              $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.bC),
              $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD)
            ]
          )
        )
      ]
    )
  );
  var $author$project$View$hasCollectionSidebar = function(model) {
    var _v0 = model.O;
    if (_v0.$ === 3) {
      return model.br;
    } else {
      return false;
    }
  };
  var $rtfeldman$elm_css$Css$flexEnd = $rtfeldman$elm_css$Css$prop1("flex-end");
  var $rtfeldman$elm_css$Css$justifyContent = function(fn) {
    return A3(
      $rtfeldman$elm_css$Css$Internal$getOverloadedProperty,
      "justifyContent",
      "justify-content",
      fn($rtfeldman$elm_css$Css$Internal$lengthForOverloadedProperty)
    );
  };
  var $rtfeldman$elm_css$Css$marginTop = $rtfeldman$elm_css$Css$prop1("margin-top");
  var $rtfeldman$elm_css$Css$paddingRight = $rtfeldman$elm_css$Css$prop1("padding-right");
  var $rtfeldman$elm_css$Css$width = $rtfeldman$elm_css$Css$prop1("width");
  var $author$project$Styles$requiredStatementDock = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$flexEnd),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$marginTop(
        $rtfeldman$elm_css$Css$px(12)
      ),
      $rtfeldman$elm_css$Css$paddingRight(
        $rtfeldman$elm_css$Css$px(8)
      )
    ]
  );
  var $rtfeldman$elm_css$Css$prop3 = F4(
    function(key, argA, argB, argC) {
      return A2($rtfeldman$elm_css$Css$property, key, argA.g8 + (" " + (argB.g8 + (" " + argC.g8))));
    }
  );
  var $rtfeldman$elm_css$Css$border3 = $rtfeldman$elm_css$Css$prop3("border");
  var $rtfeldman$elm_css$Css$prop4 = F5(
    function(key, argA, argB, argC, argD) {
      return A2($rtfeldman$elm_css$Css$property, key, argA.g8 + (" " + (argB.g8 + (" " + (argC.g8 + (" " + argD.g8))))));
    }
  );
  var $rtfeldman$elm_css$Css$borderRadius4 = $rtfeldman$elm_css$Css$prop4("border-radius");
  var $rtfeldman$elm_css$Css$hidden = { R: 0, a8: 0, g8: "hidden", bQ: 0 };
  var $rtfeldman$elm_css$Css$overflow = $rtfeldman$elm_css$Css$prop1("overflow");
  var $rtfeldman$elm_css$Css$solid = { R: 0, aS: 0, g8: "solid" };
  var $author$project$Styles$canvas = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$vh(70)
      ),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at),
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$hidden),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.au
      ),
      A2(
        $rtfeldman$elm_css$Css$Media$withMedia,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Media$all(
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Css$Media$maxWidth(
                    $rtfeldman$elm_css$Css$px(720)
                  )
                ]
              )
            )
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$height(
              $rtfeldman$elm_css$Css$vh(60)
            )
          ]
        )
      )
    ]
  );
  var $rtfeldman$elm_css$Css$borderRadius = $rtfeldman$elm_css$Css$prop1("border-radius");
  var $author$project$Styles$canvasFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $author$project$Styles$canvasWithCollectionSidebar = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $rtfeldman$elm_css$Css$position = $rtfeldman$elm_css$Css$prop1("position");
  var $rtfeldman$elm_css$Css$relative = { bE: 0, g8: "relative" };
  var $author$project$Styles$canvasWrapper = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$position($rtfeldman$elm_css$Css$relative),
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$minHeight(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$property = F2(
    function(key, value) {
      return A3(
        $rtfeldman$elm_css$VirtualDom$Styled$Attribute,
        A2($elm$virtual_dom$VirtualDom$property, key, value),
        false,
        ""
      );
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty = F2(
    function(key, string) {
      return A2(
        $rtfeldman$elm_css$VirtualDom$Styled$property,
        key,
        $elm$json$Json$Encode$string(string)
      );
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$id = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("id");
  var $author$project$View$Helpers$choose = F3(
    function(predicate, isTrue, isFalse) {
      return predicate ? isTrue(0) : isFalse(0);
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$text = function(str) {
    return $rtfeldman$elm_css$VirtualDom$Styled$Unstyled(
      $elm$virtual_dom$VirtualDom$text(str)
    );
  };
  var $rtfeldman$elm_css$Html$Styled$text = $rtfeldman$elm_css$VirtualDom$Styled$text;
  var $author$project$View$Helpers$viewIf = F2(
    function(viewFunc, condition) {
      return A3(
        $author$project$View$Helpers$choose,
        condition,
        function(_v0) {
          return viewFunc;
        },
        function(_v1) {
          return $rtfeldman$elm_css$Html$Styled$text("");
        }
      );
    }
  );
  var $rtfeldman$elm_css$Css$boxShadow4 = $rtfeldman$elm_css$Css$prop4("box-shadow");
  var $rtfeldman$elm_css$Css$flexWrap = $rtfeldman$elm_css$Css$prop1("flex-wrap");
  var $rtfeldman$elm_css$Css$wrap = { bv: 0, b8: 0, g8: "wrap" };
  var $author$project$Styles$throbber = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(64)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$px(64)
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(8)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aa),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(8)
      ),
      A4(
        $rtfeldman$elm_css$Css$boxShadow4,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(8),
        $rtfeldman$elm_css$Css$px(16),
        $author$project$Theme$theme.gS
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexWrap($rtfeldman$elm_css$Css$wrap)
    ]
  );
  var $rtfeldman$elm_css$Css$Preprocess$WithKeyframes = function(a) {
    return { $: 5, a };
  };
  var $rtfeldman$elm_css$Css$animationName = function(arg) {
    return arg.g8 === "none" || (arg.g8 === "inherit" || (arg.g8 === "unset" || arg.g8 === "initial")) ? A2($rtfeldman$elm_css$Css$prop1, "animation-name", arg) : $rtfeldman$elm_css$Css$Preprocess$WithKeyframes(arg.g8);
  };
  var $rtfeldman$elm_css$Css$Animations$custom = F2(
    function(name, value) {
      return name + (":" + value);
    }
  );
  var $rtfeldman$elm_css$Css$Internal$printKeyframeSelector = function(_v0) {
    var percentage = _v0.a;
    var properties = _v0.b;
    var propertiesStr = A3(
      $rtfeldman$elm_css$Css$String$mapJoin,
      function(_v1) {
        var prop = _v1;
        return prop + ";";
      },
      "",
      properties
    );
    var percentageStr = $elm$core$String$fromInt(percentage) + "%";
    return percentageStr + ("{" + (propertiesStr + "}"));
  };
  var $rtfeldman$elm_css$Css$Internal$compileKeyframes = function(tuples) {
    return A3($rtfeldman$elm_css$Css$String$mapJoin, $rtfeldman$elm_css$Css$Internal$printKeyframeSelector, "", tuples);
  };
  var $rtfeldman$elm_css$Css$Animations$keyframes = function(tuples) {
    return $elm$core$List$isEmpty(tuples) ? { dq: 0, dv: 0, g8: "none" } : {
      dq: 0,
      dv: 0,
      g8: $rtfeldman$elm_css$Css$Internal$compileKeyframes(tuples)
    };
  };
  var $author$project$Styles$cubeGridFrames = $rtfeldman$elm_css$Css$Animations$keyframes(
    _List_fromArray(
      [
        _Utils_Tuple2(
          0,
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$Css$Animations$custom, "transform", "scale3d(1, 1, 1)")
            ]
          )
        ),
        _Utils_Tuple2(
          35,
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$Css$Animations$custom, "transform", "scale3d(0, 0, 1)")
            ]
          )
        ),
        _Utils_Tuple2(
          70,
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$Css$Animations$custom, "transform", "scale3d(1, 1, 1)")
            ]
          )
        ),
        _Utils_Tuple2(
          100,
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$Css$Animations$custom, "transform", "scale3d(1, 1, 1)")
            ]
          )
        )
      ]
    )
  );
  var $author$project$Styles$throbberCube = function(delay) {
    return _List_fromArray(
      [
        $rtfeldman$elm_css$Css$width(
          $rtfeldman$elm_css$Css$px(16)
        ),
        $rtfeldman$elm_css$Css$height(
          $rtfeldman$elm_css$Css$px(16)
        ),
        $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.bi),
        $rtfeldman$elm_css$Css$animationName($author$project$Styles$cubeGridFrames),
        A2($rtfeldman$elm_css$Css$property, "animation-duration", "1.3s"),
        A2($rtfeldman$elm_css$Css$property, "animation-iteration-count", "infinite"),
        A2($rtfeldman$elm_css$Css$property, "animation-timing-function", "ease-in-out"),
        A2(
          $rtfeldman$elm_css$Css$property,
          "animation-delay",
          $elm$core$String$fromFloat(delay) + "s"
        )
      ]
    );
  };
  var $rtfeldman$elm_css$Css$absolute = { bE: 0, g8: "absolute" };
  var $author$project$Styles$throbberOverlay = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$position($rtfeldman$elm_css$Css$absolute),
      A2($rtfeldman$elm_css$Css$property, "inset", "0"),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "pointer-events", "none")
    ]
  );
  var $author$project$View$viewThrobber = (function() {
    var delays = _List_fromArray(
      [0.2, 0.3, 0.4, 0.1, 0.2, 0.3, 0, 0.1, 0.2]
    );
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$throbberOverlay)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$throbber)
              ]
            ),
            A2(
              $elm$core$List$map,
              function(delay) {
                return A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css(
                        $author$project$Styles$throbberCube(delay)
                      )
                    ]
                  ),
                  _List_Nil
                );
              },
              delays
            )
          )
        ]
      )
    );
  })();
  var $author$project$View$viewCanvas = F3(
    function(fullscreen, isLoading, showCollectionSidebar) {
      var baseCanvasStyles = fullscreen ? _Utils_ap($author$project$Styles$canvas, $author$project$Styles$canvasFullscreen) : $author$project$Styles$canvas;
      var canvasStyles = showCollectionSidebar ? _Utils_ap(baseCanvasStyles, $author$project$Styles$canvasWithCollectionSidebar) : baseCanvasStyles;
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$canvasWrapper)
          ]
        ),
        _List_fromArray(
          [
            A3(
              $rtfeldman$elm_css$Html$Styled$node,
              "osd-viewer",
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(canvasStyles),
                  $rtfeldman$elm_css$Html$Styled$Attributes$id("main-viewer")
                ]
              ),
              _List_Nil
            ),
            A2($author$project$View$Helpers$viewIf, $author$project$View$viewThrobber, isLoading)
          ]
        )
      );
    }
  );
  var $author$project$Msg$UserStartedCollectionSidebarResize = function(a) {
    return { $: 8, a };
  };
  var $rtfeldman$elm_css$Css$lineHeight = $rtfeldman$elm_css$Css$prop1("line-height");
  var $author$project$Styles$resizerBase = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(12)
      ),
      A2($rtfeldman$elm_css$Css$property, "flex", "0 0 12px"),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.en),
      $rtfeldman$elm_css$Css$lineHeight(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aa),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.B),
      A2($rtfeldman$elm_css$Css$property, "cursor", "ew-resize"),
      A2($rtfeldman$elm_css$Css$property, "user-select", "none"),
      A2($rtfeldman$elm_css$Css$property, "touch-action", "none"),
      A2($rtfeldman$elm_css$Css$property, "align-self", "stretch")
    ]
  );
  var $author$project$Styles$collectionResizer = $author$project$Styles$resizerBase;
  var $rtfeldman$elm_css$Css$display = $rtfeldman$elm_css$Css$prop1("display");
  var $rtfeldman$elm_css$Css$none = { aX: 0, d$: 0, R: 0, d: 0, o: 0, f1: 0, ez: 0, dq: 0, a6: 0, aN: 0, al: 0, h: 0, e: 0, dv: 0, cq: 0, gy: 0, ag: 0, cB: 0, gN: 0, bb: 0, aT: 0, W: 0, t: 0, g6: 0, g8: "none" };
  var $author$project$Styles$resizerHidden = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$display($rtfeldman$elm_css$Css$none)
    ]
  );
  var $author$project$Styles$collectionResizerHidden = $author$project$Styles$resizerHidden;
  var $elm$virtual_dom$VirtualDom$Normal = function(a) {
    return { $: 0, a };
  };
  var $elm$virtual_dom$VirtualDom$on = _VirtualDom_on;
  var $rtfeldman$elm_css$VirtualDom$Styled$on = F2(
    function(eventName, handler) {
      return A3(
        $rtfeldman$elm_css$VirtualDom$Styled$Attribute,
        A2($elm$virtual_dom$VirtualDom$on, eventName, handler),
        false,
        ""
      );
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Events$on = F2(
    function(event, decoder) {
      return A2(
        $rtfeldman$elm_css$VirtualDom$Styled$on,
        event,
        $elm$virtual_dom$VirtualDom$Normal(decoder)
      );
    }
  );
  var $author$project$View$Helpers$unpack = F3(
    function(_default, f, m) {
      if (!m.$) {
        var a = m.a;
        return f(a);
      } else {
        return _default(0);
      }
    }
  );
  var $author$project$View$Helpers$viewMaybe = F2(
    function(viewFunc, maybeBody) {
      return A3(
        $author$project$View$Helpers$unpack,
        function(_v0) {
          return $rtfeldman$elm_css$Html$Styled$text("");
        },
        viewFunc,
        maybeBody
      );
    }
  );
  var $author$project$View$CollectionExplorer$viewCollectionResizer = function(model) {
    var maybeResizer = (function() {
      var _v0 = model.O;
      if (_v0.$ === 3) {
        var resizerStyles = model.br ? $author$project$Styles$collectionResizer : _Utils_ap($author$project$Styles$collectionResizer, $author$project$Styles$collectionResizerHidden);
        return $elm$core$Maybe$Just(
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css(resizerStyles),
                A2(
                  $rtfeldman$elm_css$Html$Styled$Events$on,
                  "mousedown",
                  A2(
                    $elm$json$Json$Decode$map,
                    $author$project$Msg$UserStartedCollectionSidebarResize,
                    A2($elm$json$Json$Decode$field, "clientX", $elm$json$Json$Decode$int)
                  )
                )
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text("\u22EE")
              ]
            )
          )
        );
      } else {
        return $elm$core$Maybe$Nothing;
      }
    })();
    return A2($author$project$View$Helpers$viewMaybe, $elm$core$Basics$identity, maybeResizer);
  };
  var $rtfeldman$elm_css$Css$auto = { fA: 0, d: 0, a1: 0, cf: 0, f7: 0, a4: 0, ay: 0, al: 0, a8: 0, ag: 0, cN: 0, bd: 0, W: 0, g8: "auto" };
  var $rtfeldman$elm_css$Css$borderBottom3 = $rtfeldman$elm_css$Css$prop3("border-bottom");
  var $author$project$Styles$collectionHeader = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(12)
      ),
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq),
      A3(
        $rtfeldman$elm_css$Css$borderBottom3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      )
    ]
  );
  var $author$project$Styles$collectionPanel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$vh(70)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.au
      ),
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.bC),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$hidden)
    ]
  );
  var $author$project$Styles$panelHidden = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "border-width", "0"),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(0)
      ),
      A2($rtfeldman$elm_css$Css$property, "opacity", "0"),
      A2($rtfeldman$elm_css$Css$property, "pointer-events", "none"),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$hidden)
    ]
  );
  var $author$project$Styles$collectionPanelHidden = $author$project$Styles$panelHidden;
  var $author$project$Styles$collectionSummary = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.bw),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$lineHeight(
        $rtfeldman$elm_css$Css$num(1.4)
      )
    ]
  );
  var $author$project$Styles$sectionTitle = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B)
    ]
  );
  var $author$project$Styles$collectionTitle = _Utils_ap(
    $author$project$Styles$sectionTitle,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Css$marginBottom(
          $rtfeldman$elm_css$Css$px(4)
        )
      ]
    )
  );
  var $rtfeldman$elm_css$Css$overflowY = $rtfeldman$elm_css$Css$prop1("overflow-y");
  var $author$project$Styles$sidebarContent = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$minHeight(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.bC),
      $rtfeldman$elm_css$Css$position($rtfeldman$elm_css$Css$relative),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$hidden)
    ]
  );
  var $author$project$Styles$sidebarPane = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$position($rtfeldman$elm_css$Css$absolute),
      A2($rtfeldman$elm_css$Css$property, "inset", "0")
    ]
  );
  var $author$project$Styles$panelFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $author$project$Styles$sidebarPanelFullscreen = $author$project$Styles$panelFullscreen;
  var $elm$virtual_dom$VirtualDom$style = _VirtualDom_style;
  var $rtfeldman$elm_css$VirtualDom$Styled$style = F2(
    function(key, val) {
      return A3(
        $rtfeldman$elm_css$VirtualDom$Styled$Attribute,
        A2($elm$virtual_dom$VirtualDom$style, key, val),
        false,
        ""
      );
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$style = $rtfeldman$elm_css$VirtualDom$Styled$style;
  var $author$project$Msg$UserClickedCollectionItem = function(a) {
    return { $: 3, a };
  };
  var $rtfeldman$elm_css$Html$Styled$button = $rtfeldman$elm_css$Html$Styled$node("button");
  var $author$project$Styles$collectionExpandIcon = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(16)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$px(16)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "flex-shrink", "0")
    ]
  );
  var $author$project$Styles$listReset = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "list-style", "none"),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$marginTop(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $author$project$Styles$collectionList = $author$project$Styles$listReset;
  var $rtfeldman$elm_css$Css$cursor = $rtfeldman$elm_css$Css$prop1("cursor");
  var $rtfeldman$elm_css$Css$left = $rtfeldman$elm_css$Css$prop1("left");
  var $rtfeldman$elm_css$Css$prop2 = F3(
    function(key, argA, argB) {
      return A2($rtfeldman$elm_css$Css$property, key, argA.g8 + (" " + argB.g8));
    }
  );
  var $rtfeldman$elm_css$Css$padding2 = $rtfeldman$elm_css$Css$prop2("padding");
  var $rtfeldman$elm_css$Css$pointer = { d: 0, g8: "pointer" };
  var $rtfeldman$elm_css$Css$Preprocess$ExtendSelector = F2(
    function(a, b) {
      return { $: 1, a, b };
    }
  );
  var $rtfeldman$elm_css$Css$Structure$PseudoClassSelector = function(a) {
    return { $: 2, a };
  };
  var $rtfeldman$elm_css$Css$pseudoClass = function(_class) {
    return $rtfeldman$elm_css$Css$Preprocess$ExtendSelector(
      $rtfeldman$elm_css$Css$Structure$PseudoClassSelector(_class)
    );
  };
  var $rtfeldman$elm_css$Css$textAlign = function(fn) {
    return A3(
      $rtfeldman$elm_css$Css$Internal$getOverloadedProperty,
      "textAlign",
      "text-align",
      fn($rtfeldman$elm_css$Css$Internal$lengthForOverloadedProperty)
    );
  };
  var $rtfeldman$elm_css$Css$transparent = { ak: 0, g8: "transparent" };
  var $author$project$Styles$treeButtonBase = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($rtfeldman$elm_css$Css$transparent),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$solid,
        $rtfeldman$elm_css$Css$transparent
      ),
      A2(
        $rtfeldman$elm_css$Css$padding2,
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(8)
      ),
      $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$left),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      A2(
        $rtfeldman$elm_css$Css$pseudoClass,
        "hover",
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq)
          ]
        )
      )
    ]
  );
  var $author$project$Styles$collectionNodeButton = _Utils_ap(
    $author$project$Styles$treeButtonBase,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Css$displayFlex,
        $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
        A2($rtfeldman$elm_css$Css$property, "gap", "6px")
      ]
    )
  );
  var $rtfeldman$elm_css$Css$paddingLeft = $rtfeldman$elm_css$Css$prop1("padding-left");
  var $author$project$Styles$collectionTreeItem = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$paddingLeft(
        $rtfeldman$elm_css$Css$px(12)
      )
    ]
  );
  var $author$project$Styles$mutedBodyText = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B)
    ]
  );
  var $author$project$Styles$contentsEmpty = A2(
    $elm$core$List$cons,
    $rtfeldman$elm_css$Css$paddingLeft(
      $rtfeldman$elm_css$Css$px(12)
    ),
    $author$project$Styles$mutedBodyText
  );
  var $rtfeldman$elm_css$Html$Styled$li = $rtfeldman$elm_css$Html$Styled$node("li");
  var $rtfeldman$elm_css$Html$Styled$Events$onClick = function(msg) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$Events$on,
      "click",
      $elm$json$Json$Decode$succeed(msg)
    );
  };
  var $rtfeldman$elm_css$Html$Styled$Attributes$type_ = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("type");
  var $rtfeldman$elm_css$Html$Styled$ul = $rtfeldman$elm_css$Html$Styled$node("ul");
  var $author$project$Msg$UserClickedManifestItem = F2(
    function(a, b) {
      return { $: 5, a, b };
    }
  );
  var $author$project$Styles$manifestTreeItem = _Utils_ap(
    $author$project$Styles$treeButtonBase,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Css$paddingLeft(
          $rtfeldman$elm_css$Css$px(30)
        )
      ]
    )
  );
  var $author$project$Styles$manifestTreeItemActive = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.X),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      )
    ]
  );
  var $author$project$View$CollectionExplorer$viewManifestItem = F2(
    function(collectionState, manifest) {
      var labelText = A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, manifest.f8);
      var isActive = _Utils_eq(
        collectionState.e9,
        $elm$core$Maybe$Just(manifest.f2)
      );
      var itemStyles = isActive ? _Utils_ap($author$project$Styles$manifestTreeItem, $author$project$Styles$manifestTreeItemActive) : $author$project$Styles$manifestTreeItem;
      return A2(
        $rtfeldman$elm_css$Html$Styled$li,
        _List_Nil,
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$button,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(itemStyles),
                  $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                  $rtfeldman$elm_css$Html$Styled$Events$onClick(
                    A2($author$project$Msg$UserClickedManifestItem, manifest.f2, manifest.f2)
                  )
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text(labelText)
                ]
              )
            )
          ]
        )
      );
    }
  );
  var $author$project$View$CollectionExplorer$viewCollectionItem = F2(
    function(collectionState, item) {
      if (!item.$) {
        var collection = item.a;
        return A2($author$project$View$CollectionExplorer$viewNestedCollection, collectionState, collection);
      } else {
        var manifest = item.a;
        return A2($author$project$View$CollectionExplorer$viewManifestItem, collectionState, manifest);
      }
    }
  );
  var $author$project$View$CollectionExplorer$viewCollectionTree = F2(
    function(collectionState, items) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$ul,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$collectionList)
          ]
        ),
        A2(
          $elm$core$List$map,
          $author$project$View$CollectionExplorer$viewCollectionItem(collectionState),
          items
        )
      );
    }
  );
  var $author$project$View$CollectionExplorer$viewNestedCollection = F2(
    function(collectionState, collection) {
      var labelText = A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, collection.f8);
      var isExpanded = A2($elm$core$Set$member, collection.f2, collectionState.bt);
      var expandIcon = isExpanded ? "\u25BC" : "\u25B6";
      var childrenView = (function() {
        if (isExpanded) {
          var isLoading = A2($elm$core$Set$member, collection.f2, collectionState.am);
          var loadingView = isLoading ? _List_fromArray(
            [
              A2(
                $rtfeldman$elm_css$Html$Styled$div,
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsEmpty)
                  ]
                ),
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$text("Loading\u2026")
                  ]
                )
              )
            ]
          ) : _List_Nil;
          return A2(
            $elm$core$List$cons,
            A2($author$project$View$CollectionExplorer$viewCollectionTree, collectionState, collection.eE),
            loadingView
          );
        } else {
          return _List_Nil;
        }
      })();
      return A2(
        $rtfeldman$elm_css$Html$Styled$li,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$collectionTreeItem)
          ]
        ),
        A2(
          $elm$core$List$cons,
          A2(
            $rtfeldman$elm_css$Html$Styled$button,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$collectionNodeButton),
                $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                $rtfeldman$elm_css$Html$Styled$Events$onClick(
                  $author$project$Msg$UserClickedCollectionItem(collection.f2)
                )
              ]
            ),
            _List_fromArray(
              [
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$collectionExpandIcon)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text(expandIcon)
                    ]
                  )
                ),
                $rtfeldman$elm_css$Html$Styled$text(labelText)
              ]
            )
          ),
          childrenView
        )
      );
    }
  );
  var $author$project$View$CollectionExplorer$viewCollectionPanel = F2(
    function(model, collectionState) {
      var baseStyles = model.b9 ? _Utils_ap($author$project$Styles$collectionPanel, $author$project$Styles$sidebarPanelFullscreen) : $author$project$Styles$collectionPanel;
      var appliedStyles = model.br ? baseStyles : _Utils_ap(baseStyles, $author$project$Styles$collectionPanelHidden);
      var _v0 = collectionState.w;
      var collection = _v0.b;
      var labelText = A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, collection.f8);
      var summaryText = A2(
        $elm$core$Maybe$map,
        $author$project$IIIF$Language$extractLabelFromLanguageMap(0),
        collection.fj
      );
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css(appliedStyles),
            A2(
              $rtfeldman$elm_css$Html$Styled$Attributes$style,
              "width",
              model.br ? $elm$core$String$fromInt(model.c8) + "px" : "0px"
            )
          ]
        ),
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$collectionHeader)
                ]
              ),
              _List_fromArray(
                [
                  A2(
                    $rtfeldman$elm_css$Html$Styled$div,
                    _List_fromArray(
                      [
                        $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$collectionTitle)
                      ]
                    ),
                    _List_fromArray(
                      [
                        $rtfeldman$elm_css$Html$Styled$text(labelText)
                      ]
                    )
                  ),
                  A2(
                    $author$project$View$Helpers$viewMaybe,
                    function(summary) {
                      return A2(
                        $rtfeldman$elm_css$Html$Styled$div,
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$collectionSummary)
                          ]
                        ),
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$text(summary)
                          ]
                        )
                      );
                    },
                    summaryText
                  )
                ]
              )
            ),
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$sidebarContent)
                ]
              ),
              _List_fromArray(
                [
                  A2(
                    $rtfeldman$elm_css$Html$Styled$div,
                    _List_fromArray(
                      [
                        $rtfeldman$elm_css$Html$Styled$Attributes$css(
                          _Utils_ap(
                            $author$project$Styles$sidebarPane,
                            _List_fromArray(
                              [
                                $rtfeldman$elm_css$Css$overflowY($rtfeldman$elm_css$Css$auto)
                              ]
                            )
                          )
                        )
                      ]
                    ),
                    _List_fromArray(
                      [
                        A2($author$project$View$CollectionExplorer$viewCollectionTree, collectionState, collection.eE)
                      ]
                    )
                  )
                ]
              )
            )
          ]
        )
      );
    }
  );
  var $author$project$View$CollectionExplorer$viewCollectionSidebar = function(model) {
    var maybeCollectionState = (function() {
      var _v0 = model.O;
      if (_v0.$ === 3) {
        var collectionState = _v0.a;
        return $elm$core$Maybe$Just(collectionState);
      } else {
        return $elm$core$Maybe$Nothing;
      }
    })();
    return A2(
      $author$project$View$Helpers$viewMaybe,
      $author$project$View$CollectionExplorer$viewCollectionPanel(model),
      maybeCollectionState
    );
  };
  var $author$project$View$ManifestInfoModal$currentManifest = function(model) {
    var _v0 = model.O;
    switch (_v0.$) {
      case 2:
        var manifest = _v0.a;
        return $elm$core$Maybe$Just(manifest);
      case 3:
        var _v1 = model.aR;
        if (_v1.$ === 2) {
          var manifest = _v1.a;
          return $elm$core$Maybe$Just(manifest);
        } else {
          return $elm$core$Maybe$Nothing;
        }
      default:
        return $elm$core$Maybe$Nothing;
    }
  };
  var $rtfeldman$elm_css$Css$maxHeight = $rtfeldman$elm_css$Css$prop1("max-height");
  var $author$project$Styles$modal = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.bC),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(10)
      ),
      A2($rtfeldman$elm_css$Css$property, "width", "min(1440px, 96vw)"),
      $rtfeldman$elm_css$Css$maxHeight(
        $rtfeldman$elm_css$Css$vh(90)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A4(
        $rtfeldman$elm_css$Css$boxShadow4,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(20),
        $rtfeldman$elm_css$Css$px(40),
        $author$project$Theme$theme.gU
      )
    ]
  );
  var $author$project$Styles$modalNarrow = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "width", "min(960px, 94vw)")
    ]
  );
  var $rtfeldman$elm_css$Css$fixed = { bn: 0, bE: 0, cN: 0, g8: "fixed" };
  var $rtfeldman$elm_css$Css$zIndex = $rtfeldman$elm_css$Css$prop1("z-index");
  var $author$project$Styles$modalOverlay = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$position($rtfeldman$elm_css$Css$fixed),
      A2($rtfeldman$elm_css$Css$property, "inset", "0"),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.gv),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(24)
      ),
      $rtfeldman$elm_css$Css$zIndex(
        $rtfeldman$elm_css$Css$int(100)
      )
    ]
  );
  var $rtfeldman$elm_css$Html$Styled$a = $rtfeldman$elm_css$Html$Styled$node("a");
  var $rtfeldman$elm_css$Html$Styled$Attributes$href = function(url) {
    return A2($rtfeldman$elm_css$Html$Styled$Attributes$stringProperty, "href", url);
  };
  var $rtfeldman$elm_css$VirtualDom$Styled$attribute = F2(
    function(key, value) {
      return A3(
        $rtfeldman$elm_css$VirtualDom$Styled$Attribute,
        A2($elm$virtual_dom$VirtualDom$attribute, key, value),
        false,
        ""
      );
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$rel = $rtfeldman$elm_css$VirtualDom$Styled$attribute("rel");
  var $rtfeldman$elm_css$Html$Styled$fromUnstyled = $rtfeldman$elm_css$VirtualDom$Styled$unstyledNode;
  var $author$project$View$HtmlRenderer$normalizeHtml = function(rawHtml) {
    return A3(
      $elm$core$String$replace,
      "</p></p>",
      "</p>",
      A3(
        $elm$core$String$replace,
        "<br />",
        "<br/>",
        A3($elm$core$String$replace, "<br>", "<br/>", rawHtml)
      )
    );
  };
  var $hecrj$html_parser$Html$Parser$Element = F3(
    function(a, b, c) {
      return { $: 1, a, b, c };
    }
  );
  var $elm$parser$Parser$Advanced$Bad = F2(
    function(a, b) {
      return { $: 1, a, b };
    }
  );
  var $elm$parser$Parser$Advanced$Good = F3(
    function(a, b, c) {
      return { $: 0, a, b, c };
    }
  );
  var $elm$parser$Parser$Advanced$andThen = F2(
    function(callback, _v0) {
      var parseA = _v0;
      return function(s0) {
        var _v1 = parseA(s0);
        if (_v1.$ === 1) {
          var p = _v1.a;
          var x = _v1.b;
          return A2($elm$parser$Parser$Advanced$Bad, p, x);
        } else {
          var p1 = _v1.a;
          var a = _v1.b;
          var s1 = _v1.c;
          var _v2 = callback(a);
          var parseB = _v2;
          var _v3 = parseB(s1);
          if (_v3.$ === 1) {
            var p2 = _v3.a;
            var x = _v3.b;
            return A2($elm$parser$Parser$Advanced$Bad, p1 || p2, x);
          } else {
            var p2 = _v3.a;
            var b = _v3.b;
            var s2 = _v3.c;
            return A3($elm$parser$Parser$Advanced$Good, p1 || p2, b, s2);
          }
        }
      };
    }
  );
  var $elm$parser$Parser$andThen = $elm$parser$Parser$Advanced$andThen;
  var $elm$parser$Parser$Advanced$backtrackable = function(_v0) {
    var parse = _v0;
    return function(s0) {
      var _v1 = parse(s0);
      if (_v1.$ === 1) {
        var x = _v1.b;
        return A2($elm$parser$Parser$Advanced$Bad, false, x);
      } else {
        var a = _v1.b;
        var s1 = _v1.c;
        return A3($elm$parser$Parser$Advanced$Good, false, a, s1);
      }
    };
  };
  var $elm$parser$Parser$backtrackable = $elm$parser$Parser$Advanced$backtrackable;
  var $elm$parser$Parser$UnexpectedChar = { $: 11 };
  var $elm$parser$Parser$Advanced$AddRight = F2(
    function(a, b) {
      return { $: 1, a, b };
    }
  );
  var $elm$parser$Parser$Advanced$DeadEnd = F4(
    function(row, col, problem, contextStack) {
      return { fL: col, fM: contextStack, dD: problem, gL: row };
    }
  );
  var $elm$parser$Parser$Advanced$Empty = { $: 0 };
  var $elm$parser$Parser$Advanced$fromState = F2(
    function(s, x) {
      return A2(
        $elm$parser$Parser$Advanced$AddRight,
        $elm$parser$Parser$Advanced$Empty,
        A4($elm$parser$Parser$Advanced$DeadEnd, s.gL, s.fL, x, s.j)
      );
    }
  );
  var $elm$parser$Parser$Advanced$isSubChar = _Parser_isSubChar;
  var $elm$parser$Parser$Advanced$chompIf = F2(
    function(isGood, expecting) {
      return function(s) {
        var newOffset = A3($elm$parser$Parser$Advanced$isSubChar, isGood, s.c, s.b);
        return _Utils_eq(newOffset, -1) ? A2(
          $elm$parser$Parser$Advanced$Bad,
          false,
          A2($elm$parser$Parser$Advanced$fromState, s, expecting)
        ) : _Utils_eq(newOffset, -2) ? A3(
          $elm$parser$Parser$Advanced$Good,
          true,
          0,
          { fL: 1, j: s.j, k: s.k, c: s.c + 1, gL: s.gL + 1, b: s.b }
        ) : A3(
          $elm$parser$Parser$Advanced$Good,
          true,
          0,
          { fL: s.fL + 1, j: s.j, k: s.k, c: newOffset, gL: s.gL, b: s.b }
        );
      };
    }
  );
  var $elm$parser$Parser$chompIf = function(isGood) {
    return A2($elm$parser$Parser$Advanced$chompIf, isGood, $elm$parser$Parser$UnexpectedChar);
  };
  var $elm$parser$Parser$Advanced$chompWhileHelp = F5(
    function(isGood, offset, row, col, s0) {
      chompWhileHelp:
        while (true) {
          var newOffset = A3($elm$parser$Parser$Advanced$isSubChar, isGood, offset, s0.b);
          if (_Utils_eq(newOffset, -1)) {
            return A3(
              $elm$parser$Parser$Advanced$Good,
              _Utils_cmp(s0.c, offset) < 0,
              0,
              { fL: col, j: s0.j, k: s0.k, c: offset, gL: row, b: s0.b }
            );
          } else {
            if (_Utils_eq(newOffset, -2)) {
              var $temp$isGood = isGood, $temp$offset = offset + 1, $temp$row = row + 1, $temp$col = 1, $temp$s0 = s0;
              isGood = $temp$isGood;
              offset = $temp$offset;
              row = $temp$row;
              col = $temp$col;
              s0 = $temp$s0;
              continue chompWhileHelp;
            } else {
              var $temp$isGood = isGood, $temp$offset = newOffset, $temp$row = row, $temp$col = col + 1, $temp$s0 = s0;
              isGood = $temp$isGood;
              offset = $temp$offset;
              row = $temp$row;
              col = $temp$col;
              s0 = $temp$s0;
              continue chompWhileHelp;
            }
          }
        }
    }
  );
  var $elm$parser$Parser$Advanced$chompWhile = function(isGood) {
    return function(s) {
      return A5($elm$parser$Parser$Advanced$chompWhileHelp, isGood, s.c, s.gL, s.fL, s);
    };
  };
  var $elm$parser$Parser$chompWhile = $elm$parser$Parser$Advanced$chompWhile;
  var $elm$parser$Parser$Advanced$map2 = F3(
    function(func, _v0, _v1) {
      var parseA = _v0;
      var parseB = _v1;
      return function(s0) {
        var _v2 = parseA(s0);
        if (_v2.$ === 1) {
          var p = _v2.a;
          var x = _v2.b;
          return A2($elm$parser$Parser$Advanced$Bad, p, x);
        } else {
          var p1 = _v2.a;
          var a = _v2.b;
          var s1 = _v2.c;
          var _v3 = parseB(s1);
          if (_v3.$ === 1) {
            var p2 = _v3.a;
            var x = _v3.b;
            return A2($elm$parser$Parser$Advanced$Bad, p1 || p2, x);
          } else {
            var p2 = _v3.a;
            var b = _v3.b;
            var s2 = _v3.c;
            return A3(
              $elm$parser$Parser$Advanced$Good,
              p1 || p2,
              A2(func, a, b),
              s2
            );
          }
        }
      };
    }
  );
  var $elm$parser$Parser$Advanced$ignorer = F2(
    function(keepParser, ignoreParser) {
      return A3($elm$parser$Parser$Advanced$map2, $elm$core$Basics$always, keepParser, ignoreParser);
    }
  );
  var $elm$parser$Parser$ignorer = $elm$parser$Parser$Advanced$ignorer;
  var $hecrj$html_parser$Html$Parser$chompOneOrMore = function(fn) {
    return A2(
      $elm$parser$Parser$ignorer,
      $elm$parser$Parser$chompIf(fn),
      $elm$parser$Parser$chompWhile(fn)
    );
  };
  var $elm$parser$Parser$Advanced$mapChompedString = F2(
    function(func, _v0) {
      var parse = _v0;
      return function(s0) {
        var _v1 = parse(s0);
        if (_v1.$ === 1) {
          var p = _v1.a;
          var x = _v1.b;
          return A2($elm$parser$Parser$Advanced$Bad, p, x);
        } else {
          var p = _v1.a;
          var a = _v1.b;
          var s1 = _v1.c;
          return A3(
            $elm$parser$Parser$Advanced$Good,
            p,
            A2(
              func,
              A3($elm$core$String$slice, s0.c, s1.c, s0.b),
              a
            ),
            s1
          );
        }
      };
    }
  );
  var $elm$parser$Parser$Advanced$getChompedString = function(parser) {
    return A2($elm$parser$Parser$Advanced$mapChompedString, $elm$core$Basics$always, parser);
  };
  var $elm$parser$Parser$getChompedString = $elm$parser$Parser$Advanced$getChompedString;
  var $hecrj$html_parser$Html$Parser$isSpaceCharacter = function(c) {
    return c === " " || (c === "	" || (c === "\n" || (c === "\r" || (c === "\f" || c === "\xA0"))));
  };
  var $elm$parser$Parser$Problem = function(a) {
    return { $: 12, a };
  };
  var $elm$parser$Parser$Advanced$problem = function(x) {
    return function(s) {
      return A2(
        $elm$parser$Parser$Advanced$Bad,
        false,
        A2($elm$parser$Parser$Advanced$fromState, s, x)
      );
    };
  };
  var $elm$parser$Parser$problem = function(msg) {
    return $elm$parser$Parser$Advanced$problem(
      $elm$parser$Parser$Problem(msg)
    );
  };
  var $elm$parser$Parser$Advanced$succeed = function(a) {
    return function(s) {
      return A3($elm$parser$Parser$Advanced$Good, false, a, s);
    };
  };
  var $elm$parser$Parser$succeed = $elm$parser$Parser$Advanced$succeed;
  var $elm$core$String$toLower = _String_toLower;
  var $hecrj$html_parser$Html$Parser$closingTag = function(name) {
    var chompName = A2(
      $elm$parser$Parser$andThen,
      function(closingName) {
        return _Utils_eq(
          $elm$core$String$toLower(closingName),
          name
        ) ? $elm$parser$Parser$succeed(0) : $elm$parser$Parser$problem("closing tag does not match opening tag: " + name);
      },
      $elm$parser$Parser$getChompedString(
        $hecrj$html_parser$Html$Parser$chompOneOrMore(
          function(c) {
            return !$hecrj$html_parser$Html$Parser$isSpaceCharacter(c) && c !== ">";
          }
        )
      )
    );
    return A2(
      $elm$parser$Parser$ignorer,
      A2(
        $elm$parser$Parser$ignorer,
        A2(
          $elm$parser$Parser$ignorer,
          A2(
            $elm$parser$Parser$ignorer,
            $elm$parser$Parser$chompIf(
              $elm$core$Basics$eq("<")
            ),
            $elm$parser$Parser$chompIf(
              $elm$core$Basics$eq("/")
            )
          ),
          chompName
        ),
        $elm$parser$Parser$chompWhile($hecrj$html_parser$Html$Parser$isSpaceCharacter)
      ),
      $elm$parser$Parser$chompIf(
        $elm$core$Basics$eq(">")
      )
    );
  };
  var $hecrj$html_parser$Html$Parser$Comment = function(a) {
    return { $: 2, a };
  };
  var $elm$parser$Parser$Advanced$findSubString = _Parser_findSubString;
  var $elm$parser$Parser$Advanced$fromInfo = F4(
    function(row, col, x, context) {
      return A2(
        $elm$parser$Parser$Advanced$AddRight,
        $elm$parser$Parser$Advanced$Empty,
        A4($elm$parser$Parser$Advanced$DeadEnd, row, col, x, context)
      );
    }
  );
  var $elm$parser$Parser$Advanced$chompUntil = function(_v0) {
    var str = _v0.a;
    var expecting = _v0.b;
    return function(s) {
      var _v1 = A5($elm$parser$Parser$Advanced$findSubString, str, s.c, s.gL, s.fL, s.b);
      var newOffset = _v1.a;
      var newRow = _v1.b;
      var newCol = _v1.c;
      return _Utils_eq(newOffset, -1) ? A2(
        $elm$parser$Parser$Advanced$Bad,
        false,
        A4($elm$parser$Parser$Advanced$fromInfo, newRow, newCol, expecting, s.j)
      ) : A3(
        $elm$parser$Parser$Advanced$Good,
        _Utils_cmp(s.c, newOffset) < 0,
        0,
        { fL: newCol, j: s.j, k: s.k, c: newOffset, gL: newRow, b: s.b }
      );
    };
  };
  var $elm$parser$Parser$Expecting = function(a) {
    return { $: 0, a };
  };
  var $elm$parser$Parser$Advanced$Token = F2(
    function(a, b) {
      return { $: 0, a, b };
    }
  );
  var $elm$parser$Parser$toToken = function(str) {
    return A2(
      $elm$parser$Parser$Advanced$Token,
      str,
      $elm$parser$Parser$Expecting(str)
    );
  };
  var $elm$parser$Parser$chompUntil = function(str) {
    return $elm$parser$Parser$Advanced$chompUntil(
      $elm$parser$Parser$toToken(str)
    );
  };
  var $elm$parser$Parser$Advanced$keeper = F2(
    function(parseFunc, parseArg) {
      return A3($elm$parser$Parser$Advanced$map2, $elm$core$Basics$apL, parseFunc, parseArg);
    }
  );
  var $elm$parser$Parser$keeper = $elm$parser$Parser$Advanced$keeper;
  var $elm$parser$Parser$Advanced$isSubString = _Parser_isSubString;
  var $elm$parser$Parser$Advanced$token = function(_v0) {
    var str = _v0.a;
    var expecting = _v0.b;
    var progress = !$elm$core$String$isEmpty(str);
    return function(s) {
      var _v1 = A5($elm$parser$Parser$Advanced$isSubString, str, s.c, s.gL, s.fL, s.b);
      var newOffset = _v1.a;
      var newRow = _v1.b;
      var newCol = _v1.c;
      return _Utils_eq(newOffset, -1) ? A2(
        $elm$parser$Parser$Advanced$Bad,
        false,
        A2($elm$parser$Parser$Advanced$fromState, s, expecting)
      ) : A3(
        $elm$parser$Parser$Advanced$Good,
        progress,
        0,
        { fL: newCol, j: s.j, k: s.k, c: newOffset, gL: newRow, b: s.b }
      );
    };
  };
  var $elm$parser$Parser$token = function(str) {
    return $elm$parser$Parser$Advanced$token(
      $elm$parser$Parser$toToken(str)
    );
  };
  var $hecrj$html_parser$Html$Parser$commentString = A2(
    $elm$parser$Parser$keeper,
    A2(
      $elm$parser$Parser$ignorer,
      A2(
        $elm$parser$Parser$ignorer,
        $elm$parser$Parser$succeed($elm$core$Basics$identity),
        $elm$parser$Parser$token("<!")
      ),
      $elm$parser$Parser$token("--")
    ),
    A2(
      $elm$parser$Parser$ignorer,
      $elm$parser$Parser$getChompedString(
        $elm$parser$Parser$chompUntil("-->")
      ),
      $elm$parser$Parser$token("-->")
    )
  );
  var $elm$parser$Parser$Advanced$map = F2(
    function(func, _v0) {
      var parse = _v0;
      return function(s0) {
        var _v1 = parse(s0);
        if (!_v1.$) {
          var p = _v1.a;
          var a = _v1.b;
          var s1 = _v1.c;
          return A3(
            $elm$parser$Parser$Advanced$Good,
            p,
            func(a),
            s1
          );
        } else {
          var p = _v1.a;
          var x = _v1.b;
          return A2($elm$parser$Parser$Advanced$Bad, p, x);
        }
      };
    }
  );
  var $elm$parser$Parser$map = $elm$parser$Parser$Advanced$map;
  var $hecrj$html_parser$Html$Parser$comment = A2($elm$parser$Parser$map, $hecrj$html_parser$Html$Parser$Comment, $hecrj$html_parser$Html$Parser$commentString);
  var $hecrj$html_parser$Html$Parser$voidElements = _List_fromArray(
    ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]
  );
  var $hecrj$html_parser$Html$Parser$isVoidElement = function(name) {
    return A2($elm$core$List$member, name, $hecrj$html_parser$Html$Parser$voidElements);
  };
  var $elm$parser$Parser$Done = function(a) {
    return { $: 1, a };
  };
  var $elm$parser$Parser$Loop = function(a) {
    return { $: 0, a };
  };
  var $elm$parser$Parser$Advanced$loopHelp = F4(
    function(p, state, callback, s0) {
      loopHelp:
        while (true) {
          var _v0 = callback(state);
          var parse = _v0;
          var _v1 = parse(s0);
          if (!_v1.$) {
            var p1 = _v1.a;
            var step = _v1.b;
            var s1 = _v1.c;
            if (!step.$) {
              var newState = step.a;
              var $temp$p = p || p1, $temp$state = newState, $temp$callback = callback, $temp$s0 = s1;
              p = $temp$p;
              state = $temp$state;
              callback = $temp$callback;
              s0 = $temp$s0;
              continue loopHelp;
            } else {
              var result = step.a;
              return A3($elm$parser$Parser$Advanced$Good, p || p1, result, s1);
            }
          } else {
            var p1 = _v1.a;
            var x = _v1.b;
            return A2($elm$parser$Parser$Advanced$Bad, p || p1, x);
          }
        }
    }
  );
  var $elm$parser$Parser$Advanced$loop = F2(
    function(state, callback) {
      return function(s) {
        return A4($elm$parser$Parser$Advanced$loopHelp, false, state, callback, s);
      };
    }
  );
  var $elm$parser$Parser$Advanced$Done = function(a) {
    return { $: 1, a };
  };
  var $elm$parser$Parser$Advanced$Loop = function(a) {
    return { $: 0, a };
  };
  var $elm$parser$Parser$toAdvancedStep = function(step) {
    if (!step.$) {
      var s = step.a;
      return $elm$parser$Parser$Advanced$Loop(s);
    } else {
      var a = step.a;
      return $elm$parser$Parser$Advanced$Done(a);
    }
  };
  var $elm$parser$Parser$loop = F2(
    function(state, callback) {
      return A2(
        $elm$parser$Parser$Advanced$loop,
        state,
        function(s) {
          return A2(
            $elm$parser$Parser$map,
            $elm$parser$Parser$toAdvancedStep,
            callback(s)
          );
        }
      );
    }
  );
  var $elm$parser$Parser$Advanced$Append = F2(
    function(a, b) {
      return { $: 2, a, b };
    }
  );
  var $elm$parser$Parser$Advanced$oneOfHelp = F3(
    function(s0, bag, parsers) {
      oneOfHelp:
        while (true) {
          if (!parsers.b) {
            return A2($elm$parser$Parser$Advanced$Bad, false, bag);
          } else {
            var parse = parsers.a;
            var remainingParsers = parsers.b;
            var _v1 = parse(s0);
            if (!_v1.$) {
              var step = _v1;
              return step;
            } else {
              var step = _v1;
              var p = step.a;
              var x = step.b;
              if (p) {
                return step;
              } else {
                var $temp$s0 = s0, $temp$bag = A2($elm$parser$Parser$Advanced$Append, bag, x), $temp$parsers = remainingParsers;
                s0 = $temp$s0;
                bag = $temp$bag;
                parsers = $temp$parsers;
                continue oneOfHelp;
              }
            }
          }
        }
    }
  );
  var $elm$parser$Parser$Advanced$oneOf = function(parsers) {
    return function(s) {
      return A3($elm$parser$Parser$Advanced$oneOfHelp, s, $elm$parser$Parser$Advanced$Empty, parsers);
    };
  };
  var $elm$parser$Parser$oneOf = $elm$parser$Parser$Advanced$oneOf;
  var $hecrj$html_parser$Html$Parser$many = function(parser_) {
    return A2(
      $elm$parser$Parser$loop,
      _List_Nil,
      function(list) {
        return $elm$parser$Parser$oneOf(
          _List_fromArray(
            [
              A2(
                $elm$parser$Parser$map,
                function(_new) {
                  return $elm$parser$Parser$Loop(
                    A2($elm$core$List$cons, _new, list)
                  );
                },
                parser_
              ),
              $elm$parser$Parser$succeed(
                $elm$parser$Parser$Done(
                  $elm$core$List$reverse(list)
                )
              )
            ]
          )
        );
      }
    );
  };
  var $hecrj$html_parser$Html$Parser$isTagAttributeCharacter = function(c) {
    return !$hecrj$html_parser$Html$Parser$isSpaceCharacter(c) && (c !== '"' && (c !== "'" && (c !== ">" && (c !== "/" && c !== "="))));
  };
  var $hecrj$html_parser$Html$Parser$tagAttributeName = A2(
    $elm$parser$Parser$map,
    $elm$core$String$toLower,
    $elm$parser$Parser$getChompedString(
      $hecrj$html_parser$Html$Parser$chompOneOrMore($hecrj$html_parser$Html$Parser$isTagAttributeCharacter)
    )
  );
  var $hecrj$html_parser$Html$Parser$chompSemicolon = $elm$parser$Parser$chompIf(
    $elm$core$Basics$eq(";")
  );
  var $hecrj$html_parser$Html$Parser$NamedCharacterReferences$dict = $elm$core$Dict$fromList(
    _List_fromArray(
      [
        _Utils_Tuple2("Aacute", "\xC1"),
        _Utils_Tuple2("aacute", "\xE1"),
        _Utils_Tuple2("Abreve", "\u0102"),
        _Utils_Tuple2("abreve", "\u0103"),
        _Utils_Tuple2("ac", "\u223E"),
        _Utils_Tuple2("acd", "\u223F"),
        _Utils_Tuple2("acE", "\u223E\u0333"),
        _Utils_Tuple2("Acirc", "\xC2"),
        _Utils_Tuple2("acirc", "\xE2"),
        _Utils_Tuple2("acute", "\xB4"),
        _Utils_Tuple2("Acy", "\u0410"),
        _Utils_Tuple2("acy", "\u0430"),
        _Utils_Tuple2("AElig", "\xC6"),
        _Utils_Tuple2("aelig", "\xE6"),
        _Utils_Tuple2("af", "\u2061"),
        _Utils_Tuple2("Afr", "\u{1D504}"),
        _Utils_Tuple2("afr", "\u{1D51E}"),
        _Utils_Tuple2("Agrave", "\xC0"),
        _Utils_Tuple2("agrave", "\xE0"),
        _Utils_Tuple2("alefsym", "\u2135"),
        _Utils_Tuple2("aleph", "\u2135"),
        _Utils_Tuple2("Alpha", "\u0391"),
        _Utils_Tuple2("alpha", "\u03B1"),
        _Utils_Tuple2("Amacr", "\u0100"),
        _Utils_Tuple2("amacr", "\u0101"),
        _Utils_Tuple2("amalg", "\u2A3F"),
        _Utils_Tuple2("amp", "&"),
        _Utils_Tuple2("AMP", "&"),
        _Utils_Tuple2("andand", "\u2A55"),
        _Utils_Tuple2("And", "\u2A53"),
        _Utils_Tuple2("and", "\u2227"),
        _Utils_Tuple2("andd", "\u2A5C"),
        _Utils_Tuple2("andslope", "\u2A58"),
        _Utils_Tuple2("andv", "\u2A5A"),
        _Utils_Tuple2("ang", "\u2220"),
        _Utils_Tuple2("ange", "\u29A4"),
        _Utils_Tuple2("angle", "\u2220"),
        _Utils_Tuple2("angmsdaa", "\u29A8"),
        _Utils_Tuple2("angmsdab", "\u29A9"),
        _Utils_Tuple2("angmsdac", "\u29AA"),
        _Utils_Tuple2("angmsdad", "\u29AB"),
        _Utils_Tuple2("angmsdae", "\u29AC"),
        _Utils_Tuple2("angmsdaf", "\u29AD"),
        _Utils_Tuple2("angmsdag", "\u29AE"),
        _Utils_Tuple2("angmsdah", "\u29AF"),
        _Utils_Tuple2("angmsd", "\u2221"),
        _Utils_Tuple2("angrt", "\u221F"),
        _Utils_Tuple2("angrtvb", "\u22BE"),
        _Utils_Tuple2("angrtvbd", "\u299D"),
        _Utils_Tuple2("angsph", "\u2222"),
        _Utils_Tuple2("angst", "\xC5"),
        _Utils_Tuple2("angzarr", "\u237C"),
        _Utils_Tuple2("Aogon", "\u0104"),
        _Utils_Tuple2("aogon", "\u0105"),
        _Utils_Tuple2("Aopf", "\u{1D538}"),
        _Utils_Tuple2("aopf", "\u{1D552}"),
        _Utils_Tuple2("apacir", "\u2A6F"),
        _Utils_Tuple2("ap", "\u2248"),
        _Utils_Tuple2("apE", "\u2A70"),
        _Utils_Tuple2("ape", "\u224A"),
        _Utils_Tuple2("apid", "\u224B"),
        _Utils_Tuple2("apos", "'"),
        _Utils_Tuple2("ApplyFunction", "\u2061"),
        _Utils_Tuple2("approx", "\u2248"),
        _Utils_Tuple2("approxeq", "\u224A"),
        _Utils_Tuple2("Aring", "\xC5"),
        _Utils_Tuple2("aring", "\xE5"),
        _Utils_Tuple2("Ascr", "\u{1D49C}"),
        _Utils_Tuple2("ascr", "\u{1D4B6}"),
        _Utils_Tuple2("Assign", "\u2254"),
        _Utils_Tuple2("ast", "*"),
        _Utils_Tuple2("asymp", "\u2248"),
        _Utils_Tuple2("asympeq", "\u224D"),
        _Utils_Tuple2("Atilde", "\xC3"),
        _Utils_Tuple2("atilde", "\xE3"),
        _Utils_Tuple2("Auml", "\xC4"),
        _Utils_Tuple2("auml", "\xE4"),
        _Utils_Tuple2("awconint", "\u2233"),
        _Utils_Tuple2("awint", "\u2A11"),
        _Utils_Tuple2("backcong", "\u224C"),
        _Utils_Tuple2("backepsilon", "\u03F6"),
        _Utils_Tuple2("backprime", "\u2035"),
        _Utils_Tuple2("backsim", "\u223D"),
        _Utils_Tuple2("backsimeq", "\u22CD"),
        _Utils_Tuple2("Backslash", "\u2216"),
        _Utils_Tuple2("Barv", "\u2AE7"),
        _Utils_Tuple2("barvee", "\u22BD"),
        _Utils_Tuple2("barwed", "\u2305"),
        _Utils_Tuple2("Barwed", "\u2306"),
        _Utils_Tuple2("barwedge", "\u2305"),
        _Utils_Tuple2("bbrk", "\u23B5"),
        _Utils_Tuple2("bbrktbrk", "\u23B6"),
        _Utils_Tuple2("bcong", "\u224C"),
        _Utils_Tuple2("Bcy", "\u0411"),
        _Utils_Tuple2("bcy", "\u0431"),
        _Utils_Tuple2("bdquo", "\u201E"),
        _Utils_Tuple2("becaus", "\u2235"),
        _Utils_Tuple2("because", "\u2235"),
        _Utils_Tuple2("Because", "\u2235"),
        _Utils_Tuple2("bemptyv", "\u29B0"),
        _Utils_Tuple2("bepsi", "\u03F6"),
        _Utils_Tuple2("bernou", "\u212C"),
        _Utils_Tuple2("Bernoullis", "\u212C"),
        _Utils_Tuple2("Beta", "\u0392"),
        _Utils_Tuple2("beta", "\u03B2"),
        _Utils_Tuple2("beth", "\u2136"),
        _Utils_Tuple2("between", "\u226C"),
        _Utils_Tuple2("Bfr", "\u{1D505}"),
        _Utils_Tuple2("bfr", "\u{1D51F}"),
        _Utils_Tuple2("bigcap", "\u22C2"),
        _Utils_Tuple2("bigcirc", "\u25EF"),
        _Utils_Tuple2("bigcup", "\u22C3"),
        _Utils_Tuple2("bigodot", "\u2A00"),
        _Utils_Tuple2("bigoplus", "\u2A01"),
        _Utils_Tuple2("bigotimes", "\u2A02"),
        _Utils_Tuple2("bigsqcup", "\u2A06"),
        _Utils_Tuple2("bigstar", "\u2605"),
        _Utils_Tuple2("bigtriangledown", "\u25BD"),
        _Utils_Tuple2("bigtriangleup", "\u25B3"),
        _Utils_Tuple2("biguplus", "\u2A04"),
        _Utils_Tuple2("bigvee", "\u22C1"),
        _Utils_Tuple2("bigwedge", "\u22C0"),
        _Utils_Tuple2("bkarow", "\u290D"),
        _Utils_Tuple2("blacklozenge", "\u29EB"),
        _Utils_Tuple2("blacksquare", "\u25AA"),
        _Utils_Tuple2("blacktriangle", "\u25B4"),
        _Utils_Tuple2("blacktriangledown", "\u25BE"),
        _Utils_Tuple2("blacktriangleleft", "\u25C2"),
        _Utils_Tuple2("blacktriangleright", "\u25B8"),
        _Utils_Tuple2("blank", "\u2423"),
        _Utils_Tuple2("blk12", "\u2592"),
        _Utils_Tuple2("blk14", "\u2591"),
        _Utils_Tuple2("blk34", "\u2593"),
        _Utils_Tuple2("block", "\u2588"),
        _Utils_Tuple2("bne", "=\u20E5"),
        _Utils_Tuple2("bnequiv", "\u2261\u20E5"),
        _Utils_Tuple2("bNot", "\u2AED"),
        _Utils_Tuple2("bnot", "\u2310"),
        _Utils_Tuple2("Bopf", "\u{1D539}"),
        _Utils_Tuple2("bopf", "\u{1D553}"),
        _Utils_Tuple2("bot", "\u22A5"),
        _Utils_Tuple2("bottom", "\u22A5"),
        _Utils_Tuple2("bowtie", "\u22C8"),
        _Utils_Tuple2("boxbox", "\u29C9"),
        _Utils_Tuple2("boxdl", "\u2510"),
        _Utils_Tuple2("boxdL", "\u2555"),
        _Utils_Tuple2("boxDl", "\u2556"),
        _Utils_Tuple2("boxDL", "\u2557"),
        _Utils_Tuple2("boxdr", "\u250C"),
        _Utils_Tuple2("boxdR", "\u2552"),
        _Utils_Tuple2("boxDr", "\u2553"),
        _Utils_Tuple2("boxDR", "\u2554"),
        _Utils_Tuple2("boxh", "\u2500"),
        _Utils_Tuple2("boxH", "\u2550"),
        _Utils_Tuple2("boxhd", "\u252C"),
        _Utils_Tuple2("boxHd", "\u2564"),
        _Utils_Tuple2("boxhD", "\u2565"),
        _Utils_Tuple2("boxHD", "\u2566"),
        _Utils_Tuple2("boxhu", "\u2534"),
        _Utils_Tuple2("boxHu", "\u2567"),
        _Utils_Tuple2("boxhU", "\u2568"),
        _Utils_Tuple2("boxHU", "\u2569"),
        _Utils_Tuple2("boxminus", "\u229F"),
        _Utils_Tuple2("boxplus", "\u229E"),
        _Utils_Tuple2("boxtimes", "\u22A0"),
        _Utils_Tuple2("boxul", "\u2518"),
        _Utils_Tuple2("boxuL", "\u255B"),
        _Utils_Tuple2("boxUl", "\u255C"),
        _Utils_Tuple2("boxUL", "\u255D"),
        _Utils_Tuple2("boxur", "\u2514"),
        _Utils_Tuple2("boxuR", "\u2558"),
        _Utils_Tuple2("boxUr", "\u2559"),
        _Utils_Tuple2("boxUR", "\u255A"),
        _Utils_Tuple2("boxv", "\u2502"),
        _Utils_Tuple2("boxV", "\u2551"),
        _Utils_Tuple2("boxvh", "\u253C"),
        _Utils_Tuple2("boxvH", "\u256A"),
        _Utils_Tuple2("boxVh", "\u256B"),
        _Utils_Tuple2("boxVH", "\u256C"),
        _Utils_Tuple2("boxvl", "\u2524"),
        _Utils_Tuple2("boxvL", "\u2561"),
        _Utils_Tuple2("boxVl", "\u2562"),
        _Utils_Tuple2("boxVL", "\u2563"),
        _Utils_Tuple2("boxvr", "\u251C"),
        _Utils_Tuple2("boxvR", "\u255E"),
        _Utils_Tuple2("boxVr", "\u255F"),
        _Utils_Tuple2("boxVR", "\u2560"),
        _Utils_Tuple2("bprime", "\u2035"),
        _Utils_Tuple2("breve", "\u02D8"),
        _Utils_Tuple2("Breve", "\u02D8"),
        _Utils_Tuple2("brvbar", "\xA6"),
        _Utils_Tuple2("bscr", "\u{1D4B7}"),
        _Utils_Tuple2("Bscr", "\u212C"),
        _Utils_Tuple2("bsemi", "\u204F"),
        _Utils_Tuple2("bsim", "\u223D"),
        _Utils_Tuple2("bsime", "\u22CD"),
        _Utils_Tuple2("bsolb", "\u29C5"),
        _Utils_Tuple2("bsol", "\\"),
        _Utils_Tuple2("bsolhsub", "\u27C8"),
        _Utils_Tuple2("bull", "\u2022"),
        _Utils_Tuple2("bullet", "\u2022"),
        _Utils_Tuple2("bump", "\u224E"),
        _Utils_Tuple2("bumpE", "\u2AAE"),
        _Utils_Tuple2("bumpe", "\u224F"),
        _Utils_Tuple2("Bumpeq", "\u224E"),
        _Utils_Tuple2("bumpeq", "\u224F"),
        _Utils_Tuple2("Cacute", "\u0106"),
        _Utils_Tuple2("cacute", "\u0107"),
        _Utils_Tuple2("capand", "\u2A44"),
        _Utils_Tuple2("capbrcup", "\u2A49"),
        _Utils_Tuple2("capcap", "\u2A4B"),
        _Utils_Tuple2("cap", "\u2229"),
        _Utils_Tuple2("Cap", "\u22D2"),
        _Utils_Tuple2("capcup", "\u2A47"),
        _Utils_Tuple2("capdot", "\u2A40"),
        _Utils_Tuple2("CapitalDifferentialD", "\u2145"),
        _Utils_Tuple2("caps", "\u2229\uFE00"),
        _Utils_Tuple2("caret", "\u2041"),
        _Utils_Tuple2("caron", "\u02C7"),
        _Utils_Tuple2("Cayleys", "\u212D"),
        _Utils_Tuple2("ccaps", "\u2A4D"),
        _Utils_Tuple2("Ccaron", "\u010C"),
        _Utils_Tuple2("ccaron", "\u010D"),
        _Utils_Tuple2("Ccedil", "\xC7"),
        _Utils_Tuple2("ccedil", "\xE7"),
        _Utils_Tuple2("Ccirc", "\u0108"),
        _Utils_Tuple2("ccirc", "\u0109"),
        _Utils_Tuple2("Cconint", "\u2230"),
        _Utils_Tuple2("ccups", "\u2A4C"),
        _Utils_Tuple2("ccupssm", "\u2A50"),
        _Utils_Tuple2("Cdot", "\u010A"),
        _Utils_Tuple2("cdot", "\u010B"),
        _Utils_Tuple2("cedil", "\xB8"),
        _Utils_Tuple2("Cedilla", "\xB8"),
        _Utils_Tuple2("cemptyv", "\u29B2"),
        _Utils_Tuple2("cent", "\xA2"),
        _Utils_Tuple2("centerdot", "\xB7"),
        _Utils_Tuple2("CenterDot", "\xB7"),
        _Utils_Tuple2("cfr", "\u{1D520}"),
        _Utils_Tuple2("Cfr", "\u212D"),
        _Utils_Tuple2("CHcy", "\u0427"),
        _Utils_Tuple2("chcy", "\u0447"),
        _Utils_Tuple2("check", "\u2713"),
        _Utils_Tuple2("checkmark", "\u2713"),
        _Utils_Tuple2("Chi", "\u03A7"),
        _Utils_Tuple2("chi", "\u03C7"),
        _Utils_Tuple2("circ", "\u02C6"),
        _Utils_Tuple2("circeq", "\u2257"),
        _Utils_Tuple2("circlearrowleft", "\u21BA"),
        _Utils_Tuple2("circlearrowright", "\u21BB"),
        _Utils_Tuple2("circledast", "\u229B"),
        _Utils_Tuple2("circledcirc", "\u229A"),
        _Utils_Tuple2("circleddash", "\u229D"),
        _Utils_Tuple2("CircleDot", "\u2299"),
        _Utils_Tuple2("circledR", "\xAE"),
        _Utils_Tuple2("circledS", "\u24C8"),
        _Utils_Tuple2("CircleMinus", "\u2296"),
        _Utils_Tuple2("CirclePlus", "\u2295"),
        _Utils_Tuple2("CircleTimes", "\u2297"),
        _Utils_Tuple2("cir", "\u25CB"),
        _Utils_Tuple2("cirE", "\u29C3"),
        _Utils_Tuple2("cire", "\u2257"),
        _Utils_Tuple2("cirfnint", "\u2A10"),
        _Utils_Tuple2("cirmid", "\u2AEF"),
        _Utils_Tuple2("cirscir", "\u29C2"),
        _Utils_Tuple2("ClockwiseContourIntegral", "\u2232"),
        _Utils_Tuple2("CloseCurlyDoubleQuote", "\u201D"),
        _Utils_Tuple2("CloseCurlyQuote", "\u2019"),
        _Utils_Tuple2("clubs", "\u2663"),
        _Utils_Tuple2("clubsuit", "\u2663"),
        _Utils_Tuple2("colon", ":"),
        _Utils_Tuple2("Colon", "\u2237"),
        _Utils_Tuple2("Colone", "\u2A74"),
        _Utils_Tuple2("colone", "\u2254"),
        _Utils_Tuple2("coloneq", "\u2254"),
        _Utils_Tuple2("comma", ","),
        _Utils_Tuple2("commat", "@"),
        _Utils_Tuple2("comp", "\u2201"),
        _Utils_Tuple2("compfn", "\u2218"),
        _Utils_Tuple2("complement", "\u2201"),
        _Utils_Tuple2("complexes", "\u2102"),
        _Utils_Tuple2("cong", "\u2245"),
        _Utils_Tuple2("congdot", "\u2A6D"),
        _Utils_Tuple2("Congruent", "\u2261"),
        _Utils_Tuple2("conint", "\u222E"),
        _Utils_Tuple2("Conint", "\u222F"),
        _Utils_Tuple2("ContourIntegral", "\u222E"),
        _Utils_Tuple2("copf", "\u{1D554}"),
        _Utils_Tuple2("Copf", "\u2102"),
        _Utils_Tuple2("coprod", "\u2210"),
        _Utils_Tuple2("Coproduct", "\u2210"),
        _Utils_Tuple2("copy", "\xA9"),
        _Utils_Tuple2("COPY", "\xA9"),
        _Utils_Tuple2("copysr", "\u2117"),
        _Utils_Tuple2("CounterClockwiseContourIntegral", "\u2233"),
        _Utils_Tuple2("crarr", "\u21B5"),
        _Utils_Tuple2("cross", "\u2717"),
        _Utils_Tuple2("Cross", "\u2A2F"),
        _Utils_Tuple2("Cscr", "\u{1D49E}"),
        _Utils_Tuple2("cscr", "\u{1D4B8}"),
        _Utils_Tuple2("csub", "\u2ACF"),
        _Utils_Tuple2("csube", "\u2AD1"),
        _Utils_Tuple2("csup", "\u2AD0"),
        _Utils_Tuple2("csupe", "\u2AD2"),
        _Utils_Tuple2("ctdot", "\u22EF"),
        _Utils_Tuple2("cudarrl", "\u2938"),
        _Utils_Tuple2("cudarrr", "\u2935"),
        _Utils_Tuple2("cuepr", "\u22DE"),
        _Utils_Tuple2("cuesc", "\u22DF"),
        _Utils_Tuple2("cularr", "\u21B6"),
        _Utils_Tuple2("cularrp", "\u293D"),
        _Utils_Tuple2("cupbrcap", "\u2A48"),
        _Utils_Tuple2("cupcap", "\u2A46"),
        _Utils_Tuple2("CupCap", "\u224D"),
        _Utils_Tuple2("cup", "\u222A"),
        _Utils_Tuple2("Cup", "\u22D3"),
        _Utils_Tuple2("cupcup", "\u2A4A"),
        _Utils_Tuple2("cupdot", "\u228D"),
        _Utils_Tuple2("cupor", "\u2A45"),
        _Utils_Tuple2("cups", "\u222A\uFE00"),
        _Utils_Tuple2("curarr", "\u21B7"),
        _Utils_Tuple2("curarrm", "\u293C"),
        _Utils_Tuple2("curlyeqprec", "\u22DE"),
        _Utils_Tuple2("curlyeqsucc", "\u22DF"),
        _Utils_Tuple2("curlyvee", "\u22CE"),
        _Utils_Tuple2("curlywedge", "\u22CF"),
        _Utils_Tuple2("curren", "\xA4"),
        _Utils_Tuple2("curvearrowleft", "\u21B6"),
        _Utils_Tuple2("curvearrowright", "\u21B7"),
        _Utils_Tuple2("cuvee", "\u22CE"),
        _Utils_Tuple2("cuwed", "\u22CF"),
        _Utils_Tuple2("cwconint", "\u2232"),
        _Utils_Tuple2("cwint", "\u2231"),
        _Utils_Tuple2("cylcty", "\u232D"),
        _Utils_Tuple2("dagger", "\u2020"),
        _Utils_Tuple2("Dagger", "\u2021"),
        _Utils_Tuple2("daleth", "\u2138"),
        _Utils_Tuple2("darr", "\u2193"),
        _Utils_Tuple2("Darr", "\u21A1"),
        _Utils_Tuple2("dArr", "\u21D3"),
        _Utils_Tuple2("dash", "\u2010"),
        _Utils_Tuple2("Dashv", "\u2AE4"),
        _Utils_Tuple2("dashv", "\u22A3"),
        _Utils_Tuple2("dbkarow", "\u290F"),
        _Utils_Tuple2("dblac", "\u02DD"),
        _Utils_Tuple2("Dcaron", "\u010E"),
        _Utils_Tuple2("dcaron", "\u010F"),
        _Utils_Tuple2("Dcy", "\u0414"),
        _Utils_Tuple2("dcy", "\u0434"),
        _Utils_Tuple2("ddagger", "\u2021"),
        _Utils_Tuple2("ddarr", "\u21CA"),
        _Utils_Tuple2("DD", "\u2145"),
        _Utils_Tuple2("dd", "\u2146"),
        _Utils_Tuple2("DDotrahd", "\u2911"),
        _Utils_Tuple2("ddotseq", "\u2A77"),
        _Utils_Tuple2("deg", "\xB0"),
        _Utils_Tuple2("Del", "\u2207"),
        _Utils_Tuple2("Delta", "\u0394"),
        _Utils_Tuple2("delta", "\u03B4"),
        _Utils_Tuple2("demptyv", "\u29B1"),
        _Utils_Tuple2("dfisht", "\u297F"),
        _Utils_Tuple2("Dfr", "\u{1D507}"),
        _Utils_Tuple2("dfr", "\u{1D521}"),
        _Utils_Tuple2("dHar", "\u2965"),
        _Utils_Tuple2("dharl", "\u21C3"),
        _Utils_Tuple2("dharr", "\u21C2"),
        _Utils_Tuple2("DiacriticalAcute", "\xB4"),
        _Utils_Tuple2("DiacriticalDot", "\u02D9"),
        _Utils_Tuple2("DiacriticalDoubleAcute", "\u02DD"),
        _Utils_Tuple2("DiacriticalGrave", "`"),
        _Utils_Tuple2("DiacriticalTilde", "\u02DC"),
        _Utils_Tuple2("diam", "\u22C4"),
        _Utils_Tuple2("diamond", "\u22C4"),
        _Utils_Tuple2("Diamond", "\u22C4"),
        _Utils_Tuple2("diamondsuit", "\u2666"),
        _Utils_Tuple2("diams", "\u2666"),
        _Utils_Tuple2("die", "\xA8"),
        _Utils_Tuple2("DifferentialD", "\u2146"),
        _Utils_Tuple2("digamma", "\u03DD"),
        _Utils_Tuple2("disin", "\u22F2"),
        _Utils_Tuple2("div", "\xF7"),
        _Utils_Tuple2("divide", "\xF7"),
        _Utils_Tuple2("divideontimes", "\u22C7"),
        _Utils_Tuple2("divonx", "\u22C7"),
        _Utils_Tuple2("DJcy", "\u0402"),
        _Utils_Tuple2("djcy", "\u0452"),
        _Utils_Tuple2("dlcorn", "\u231E"),
        _Utils_Tuple2("dlcrop", "\u230D"),
        _Utils_Tuple2("dollar", "$"),
        _Utils_Tuple2("Dopf", "\u{1D53B}"),
        _Utils_Tuple2("dopf", "\u{1D555}"),
        _Utils_Tuple2("Dot", "\xA8"),
        _Utils_Tuple2("dot", "\u02D9"),
        _Utils_Tuple2("DotDot", "\u20DC"),
        _Utils_Tuple2("doteq", "\u2250"),
        _Utils_Tuple2("doteqdot", "\u2251"),
        _Utils_Tuple2("DotEqual", "\u2250"),
        _Utils_Tuple2("dotminus", "\u2238"),
        _Utils_Tuple2("dotplus", "\u2214"),
        _Utils_Tuple2("dotsquare", "\u22A1"),
        _Utils_Tuple2("doublebarwedge", "\u2306"),
        _Utils_Tuple2("DoubleContourIntegral", "\u222F"),
        _Utils_Tuple2("DoubleDot", "\xA8"),
        _Utils_Tuple2("DoubleDownArrow", "\u21D3"),
        _Utils_Tuple2("DoubleLeftArrow", "\u21D0"),
        _Utils_Tuple2("DoubleLeftRightArrow", "\u21D4"),
        _Utils_Tuple2("DoubleLeftTee", "\u2AE4"),
        _Utils_Tuple2("DoubleLongLeftArrow", "\u27F8"),
        _Utils_Tuple2("DoubleLongLeftRightArrow", "\u27FA"),
        _Utils_Tuple2("DoubleLongRightArrow", "\u27F9"),
        _Utils_Tuple2("DoubleRightArrow", "\u21D2"),
        _Utils_Tuple2("DoubleRightTee", "\u22A8"),
        _Utils_Tuple2("DoubleUpArrow", "\u21D1"),
        _Utils_Tuple2("DoubleUpDownArrow", "\u21D5"),
        _Utils_Tuple2("DoubleVerticalBar", "\u2225"),
        _Utils_Tuple2("DownArrowBar", "\u2913"),
        _Utils_Tuple2("downarrow", "\u2193"),
        _Utils_Tuple2("DownArrow", "\u2193"),
        _Utils_Tuple2("Downarrow", "\u21D3"),
        _Utils_Tuple2("DownArrowUpArrow", "\u21F5"),
        _Utils_Tuple2("DownBreve", "\u0311"),
        _Utils_Tuple2("downdownarrows", "\u21CA"),
        _Utils_Tuple2("downharpoonleft", "\u21C3"),
        _Utils_Tuple2("downharpoonright", "\u21C2"),
        _Utils_Tuple2("DownLeftRightVector", "\u2950"),
        _Utils_Tuple2("DownLeftTeeVector", "\u295E"),
        _Utils_Tuple2("DownLeftVectorBar", "\u2956"),
        _Utils_Tuple2("DownLeftVector", "\u21BD"),
        _Utils_Tuple2("DownRightTeeVector", "\u295F"),
        _Utils_Tuple2("DownRightVectorBar", "\u2957"),
        _Utils_Tuple2("DownRightVector", "\u21C1"),
        _Utils_Tuple2("DownTeeArrow", "\u21A7"),
        _Utils_Tuple2("DownTee", "\u22A4"),
        _Utils_Tuple2("drbkarow", "\u2910"),
        _Utils_Tuple2("drcorn", "\u231F"),
        _Utils_Tuple2("drcrop", "\u230C"),
        _Utils_Tuple2("Dscr", "\u{1D49F}"),
        _Utils_Tuple2("dscr", "\u{1D4B9}"),
        _Utils_Tuple2("DScy", "\u0405"),
        _Utils_Tuple2("dscy", "\u0455"),
        _Utils_Tuple2("dsol", "\u29F6"),
        _Utils_Tuple2("Dstrok", "\u0110"),
        _Utils_Tuple2("dstrok", "\u0111"),
        _Utils_Tuple2("dtdot", "\u22F1"),
        _Utils_Tuple2("dtri", "\u25BF"),
        _Utils_Tuple2("dtrif", "\u25BE"),
        _Utils_Tuple2("duarr", "\u21F5"),
        _Utils_Tuple2("duhar", "\u296F"),
        _Utils_Tuple2("dwangle", "\u29A6"),
        _Utils_Tuple2("DZcy", "\u040F"),
        _Utils_Tuple2("dzcy", "\u045F"),
        _Utils_Tuple2("dzigrarr", "\u27FF"),
        _Utils_Tuple2("Eacute", "\xC9"),
        _Utils_Tuple2("eacute", "\xE9"),
        _Utils_Tuple2("easter", "\u2A6E"),
        _Utils_Tuple2("Ecaron", "\u011A"),
        _Utils_Tuple2("ecaron", "\u011B"),
        _Utils_Tuple2("Ecirc", "\xCA"),
        _Utils_Tuple2("ecirc", "\xEA"),
        _Utils_Tuple2("ecir", "\u2256"),
        _Utils_Tuple2("ecolon", "\u2255"),
        _Utils_Tuple2("Ecy", "\u042D"),
        _Utils_Tuple2("ecy", "\u044D"),
        _Utils_Tuple2("eDDot", "\u2A77"),
        _Utils_Tuple2("Edot", "\u0116"),
        _Utils_Tuple2("edot", "\u0117"),
        _Utils_Tuple2("eDot", "\u2251"),
        _Utils_Tuple2("ee", "\u2147"),
        _Utils_Tuple2("efDot", "\u2252"),
        _Utils_Tuple2("Efr", "\u{1D508}"),
        _Utils_Tuple2("efr", "\u{1D522}"),
        _Utils_Tuple2("eg", "\u2A9A"),
        _Utils_Tuple2("Egrave", "\xC8"),
        _Utils_Tuple2("egrave", "\xE8"),
        _Utils_Tuple2("egs", "\u2A96"),
        _Utils_Tuple2("egsdot", "\u2A98"),
        _Utils_Tuple2("el", "\u2A99"),
        _Utils_Tuple2("Element", "\u2208"),
        _Utils_Tuple2("elinters", "\u23E7"),
        _Utils_Tuple2("ell", "\u2113"),
        _Utils_Tuple2("els", "\u2A95"),
        _Utils_Tuple2("elsdot", "\u2A97"),
        _Utils_Tuple2("Emacr", "\u0112"),
        _Utils_Tuple2("emacr", "\u0113"),
        _Utils_Tuple2("empty", "\u2205"),
        _Utils_Tuple2("emptyset", "\u2205"),
        _Utils_Tuple2("EmptySmallSquare", "\u25FB"),
        _Utils_Tuple2("emptyv", "\u2205"),
        _Utils_Tuple2("EmptyVerySmallSquare", "\u25AB"),
        _Utils_Tuple2("emsp13", "\u2004"),
        _Utils_Tuple2("emsp14", "\u2005"),
        _Utils_Tuple2("emsp", "\u2003"),
        _Utils_Tuple2("ENG", "\u014A"),
        _Utils_Tuple2("eng", "\u014B"),
        _Utils_Tuple2("ensp", "\u2002"),
        _Utils_Tuple2("Eogon", "\u0118"),
        _Utils_Tuple2("eogon", "\u0119"),
        _Utils_Tuple2("Eopf", "\u{1D53C}"),
        _Utils_Tuple2("eopf", "\u{1D556}"),
        _Utils_Tuple2("epar", "\u22D5"),
        _Utils_Tuple2("eparsl", "\u29E3"),
        _Utils_Tuple2("eplus", "\u2A71"),
        _Utils_Tuple2("epsi", "\u03B5"),
        _Utils_Tuple2("Epsilon", "\u0395"),
        _Utils_Tuple2("epsilon", "\u03B5"),
        _Utils_Tuple2("epsiv", "\u03F5"),
        _Utils_Tuple2("eqcirc", "\u2256"),
        _Utils_Tuple2("eqcolon", "\u2255"),
        _Utils_Tuple2("eqsim", "\u2242"),
        _Utils_Tuple2("eqslantgtr", "\u2A96"),
        _Utils_Tuple2("eqslantless", "\u2A95"),
        _Utils_Tuple2("Equal", "\u2A75"),
        _Utils_Tuple2("equals", "="),
        _Utils_Tuple2("EqualTilde", "\u2242"),
        _Utils_Tuple2("equest", "\u225F"),
        _Utils_Tuple2("Equilibrium", "\u21CC"),
        _Utils_Tuple2("equiv", "\u2261"),
        _Utils_Tuple2("equivDD", "\u2A78"),
        _Utils_Tuple2("eqvparsl", "\u29E5"),
        _Utils_Tuple2("erarr", "\u2971"),
        _Utils_Tuple2("erDot", "\u2253"),
        _Utils_Tuple2("escr", "\u212F"),
        _Utils_Tuple2("Escr", "\u2130"),
        _Utils_Tuple2("esdot", "\u2250"),
        _Utils_Tuple2("Esim", "\u2A73"),
        _Utils_Tuple2("esim", "\u2242"),
        _Utils_Tuple2("Eta", "\u0397"),
        _Utils_Tuple2("eta", "\u03B7"),
        _Utils_Tuple2("ETH", "\xD0"),
        _Utils_Tuple2("eth", "\xF0"),
        _Utils_Tuple2("Euml", "\xCB"),
        _Utils_Tuple2("euml", "\xEB"),
        _Utils_Tuple2("euro", "\u20AC"),
        _Utils_Tuple2("excl", "!"),
        _Utils_Tuple2("exist", "\u2203"),
        _Utils_Tuple2("Exists", "\u2203"),
        _Utils_Tuple2("expectation", "\u2130"),
        _Utils_Tuple2("exponentiale", "\u2147"),
        _Utils_Tuple2("ExponentialE", "\u2147"),
        _Utils_Tuple2("fallingdotseq", "\u2252"),
        _Utils_Tuple2("Fcy", "\u0424"),
        _Utils_Tuple2("fcy", "\u0444"),
        _Utils_Tuple2("female", "\u2640"),
        _Utils_Tuple2("ffilig", "\uFB03"),
        _Utils_Tuple2("fflig", "\uFB00"),
        _Utils_Tuple2("ffllig", "\uFB04"),
        _Utils_Tuple2("Ffr", "\u{1D509}"),
        _Utils_Tuple2("ffr", "\u{1D523}"),
        _Utils_Tuple2("filig", "\uFB01"),
        _Utils_Tuple2("FilledSmallSquare", "\u25FC"),
        _Utils_Tuple2("FilledVerySmallSquare", "\u25AA"),
        _Utils_Tuple2("fjlig", "fj"),
        _Utils_Tuple2("flat", "\u266D"),
        _Utils_Tuple2("fllig", "\uFB02"),
        _Utils_Tuple2("fltns", "\u25B1"),
        _Utils_Tuple2("fnof", "\u0192"),
        _Utils_Tuple2("Fopf", "\u{1D53D}"),
        _Utils_Tuple2("fopf", "\u{1D557}"),
        _Utils_Tuple2("forall", "\u2200"),
        _Utils_Tuple2("ForAll", "\u2200"),
        _Utils_Tuple2("fork", "\u22D4"),
        _Utils_Tuple2("forkv", "\u2AD9"),
        _Utils_Tuple2("Fouriertrf", "\u2131"),
        _Utils_Tuple2("fpartint", "\u2A0D"),
        _Utils_Tuple2("frac12", "\xBD"),
        _Utils_Tuple2("frac13", "\u2153"),
        _Utils_Tuple2("frac14", "\xBC"),
        _Utils_Tuple2("frac15", "\u2155"),
        _Utils_Tuple2("frac16", "\u2159"),
        _Utils_Tuple2("frac18", "\u215B"),
        _Utils_Tuple2("frac23", "\u2154"),
        _Utils_Tuple2("frac25", "\u2156"),
        _Utils_Tuple2("frac34", "\xBE"),
        _Utils_Tuple2("frac35", "\u2157"),
        _Utils_Tuple2("frac38", "\u215C"),
        _Utils_Tuple2("frac45", "\u2158"),
        _Utils_Tuple2("frac56", "\u215A"),
        _Utils_Tuple2("frac58", "\u215D"),
        _Utils_Tuple2("frac78", "\u215E"),
        _Utils_Tuple2("frasl", "\u2044"),
        _Utils_Tuple2("frown", "\u2322"),
        _Utils_Tuple2("fscr", "\u{1D4BB}"),
        _Utils_Tuple2("Fscr", "\u2131"),
        _Utils_Tuple2("gacute", "\u01F5"),
        _Utils_Tuple2("Gamma", "\u0393"),
        _Utils_Tuple2("gamma", "\u03B3"),
        _Utils_Tuple2("Gammad", "\u03DC"),
        _Utils_Tuple2("gammad", "\u03DD"),
        _Utils_Tuple2("gap", "\u2A86"),
        _Utils_Tuple2("Gbreve", "\u011E"),
        _Utils_Tuple2("gbreve", "\u011F"),
        _Utils_Tuple2("Gcedil", "\u0122"),
        _Utils_Tuple2("Gcirc", "\u011C"),
        _Utils_Tuple2("gcirc", "\u011D"),
        _Utils_Tuple2("Gcy", "\u0413"),
        _Utils_Tuple2("gcy", "\u0433"),
        _Utils_Tuple2("Gdot", "\u0120"),
        _Utils_Tuple2("gdot", "\u0121"),
        _Utils_Tuple2("ge", "\u2265"),
        _Utils_Tuple2("gE", "\u2267"),
        _Utils_Tuple2("gEl", "\u2A8C"),
        _Utils_Tuple2("gel", "\u22DB"),
        _Utils_Tuple2("geq", "\u2265"),
        _Utils_Tuple2("geqq", "\u2267"),
        _Utils_Tuple2("geqslant", "\u2A7E"),
        _Utils_Tuple2("gescc", "\u2AA9"),
        _Utils_Tuple2("ges", "\u2A7E"),
        _Utils_Tuple2("gesdot", "\u2A80"),
        _Utils_Tuple2("gesdoto", "\u2A82"),
        _Utils_Tuple2("gesdotol", "\u2A84"),
        _Utils_Tuple2("gesl", "\u22DB\uFE00"),
        _Utils_Tuple2("gesles", "\u2A94"),
        _Utils_Tuple2("Gfr", "\u{1D50A}"),
        _Utils_Tuple2("gfr", "\u{1D524}"),
        _Utils_Tuple2("gg", "\u226B"),
        _Utils_Tuple2("Gg", "\u22D9"),
        _Utils_Tuple2("ggg", "\u22D9"),
        _Utils_Tuple2("gimel", "\u2137"),
        _Utils_Tuple2("GJcy", "\u0403"),
        _Utils_Tuple2("gjcy", "\u0453"),
        _Utils_Tuple2("gla", "\u2AA5"),
        _Utils_Tuple2("gl", "\u2277"),
        _Utils_Tuple2("glE", "\u2A92"),
        _Utils_Tuple2("glj", "\u2AA4"),
        _Utils_Tuple2("gnap", "\u2A8A"),
        _Utils_Tuple2("gnapprox", "\u2A8A"),
        _Utils_Tuple2("gne", "\u2A88"),
        _Utils_Tuple2("gnE", "\u2269"),
        _Utils_Tuple2("gneq", "\u2A88"),
        _Utils_Tuple2("gneqq", "\u2269"),
        _Utils_Tuple2("gnsim", "\u22E7"),
        _Utils_Tuple2("Gopf", "\u{1D53E}"),
        _Utils_Tuple2("gopf", "\u{1D558}"),
        _Utils_Tuple2("grave", "`"),
        _Utils_Tuple2("GreaterEqual", "\u2265"),
        _Utils_Tuple2("GreaterEqualLess", "\u22DB"),
        _Utils_Tuple2("GreaterFullEqual", "\u2267"),
        _Utils_Tuple2("GreaterGreater", "\u2AA2"),
        _Utils_Tuple2("GreaterLess", "\u2277"),
        _Utils_Tuple2("GreaterSlantEqual", "\u2A7E"),
        _Utils_Tuple2("GreaterTilde", "\u2273"),
        _Utils_Tuple2("Gscr", "\u{1D4A2}"),
        _Utils_Tuple2("gscr", "\u210A"),
        _Utils_Tuple2("gsim", "\u2273"),
        _Utils_Tuple2("gsime", "\u2A8E"),
        _Utils_Tuple2("gsiml", "\u2A90"),
        _Utils_Tuple2("gtcc", "\u2AA7"),
        _Utils_Tuple2("gtcir", "\u2A7A"),
        _Utils_Tuple2("gt", ">"),
        _Utils_Tuple2("GT", ">"),
        _Utils_Tuple2("Gt", "\u226B"),
        _Utils_Tuple2("gtdot", "\u22D7"),
        _Utils_Tuple2("gtlPar", "\u2995"),
        _Utils_Tuple2("gtquest", "\u2A7C"),
        _Utils_Tuple2("gtrapprox", "\u2A86"),
        _Utils_Tuple2("gtrarr", "\u2978"),
        _Utils_Tuple2("gtrdot", "\u22D7"),
        _Utils_Tuple2("gtreqless", "\u22DB"),
        _Utils_Tuple2("gtreqqless", "\u2A8C"),
        _Utils_Tuple2("gtrless", "\u2277"),
        _Utils_Tuple2("gtrsim", "\u2273"),
        _Utils_Tuple2("gvertneqq", "\u2269\uFE00"),
        _Utils_Tuple2("gvnE", "\u2269\uFE00"),
        _Utils_Tuple2("Hacek", "\u02C7"),
        _Utils_Tuple2("hairsp", "\u200A"),
        _Utils_Tuple2("half", "\xBD"),
        _Utils_Tuple2("hamilt", "\u210B"),
        _Utils_Tuple2("HARDcy", "\u042A"),
        _Utils_Tuple2("hardcy", "\u044A"),
        _Utils_Tuple2("harrcir", "\u2948"),
        _Utils_Tuple2("harr", "\u2194"),
        _Utils_Tuple2("hArr", "\u21D4"),
        _Utils_Tuple2("harrw", "\u21AD"),
        _Utils_Tuple2("Hat", "^"),
        _Utils_Tuple2("hbar", "\u210F"),
        _Utils_Tuple2("Hcirc", "\u0124"),
        _Utils_Tuple2("hcirc", "\u0125"),
        _Utils_Tuple2("hearts", "\u2665"),
        _Utils_Tuple2("heartsuit", "\u2665"),
        _Utils_Tuple2("hellip", "\u2026"),
        _Utils_Tuple2("hercon", "\u22B9"),
        _Utils_Tuple2("hfr", "\u{1D525}"),
        _Utils_Tuple2("Hfr", "\u210C"),
        _Utils_Tuple2("HilbertSpace", "\u210B"),
        _Utils_Tuple2("hksearow", "\u2925"),
        _Utils_Tuple2("hkswarow", "\u2926"),
        _Utils_Tuple2("hoarr", "\u21FF"),
        _Utils_Tuple2("homtht", "\u223B"),
        _Utils_Tuple2("hookleftarrow", "\u21A9"),
        _Utils_Tuple2("hookrightarrow", "\u21AA"),
        _Utils_Tuple2("hopf", "\u{1D559}"),
        _Utils_Tuple2("Hopf", "\u210D"),
        _Utils_Tuple2("horbar", "\u2015"),
        _Utils_Tuple2("HorizontalLine", "\u2500"),
        _Utils_Tuple2("hscr", "\u{1D4BD}"),
        _Utils_Tuple2("Hscr", "\u210B"),
        _Utils_Tuple2("hslash", "\u210F"),
        _Utils_Tuple2("Hstrok", "\u0126"),
        _Utils_Tuple2("hstrok", "\u0127"),
        _Utils_Tuple2("HumpDownHump", "\u224E"),
        _Utils_Tuple2("HumpEqual", "\u224F"),
        _Utils_Tuple2("hybull", "\u2043"),
        _Utils_Tuple2("hyphen", "\u2010"),
        _Utils_Tuple2("Iacute", "\xCD"),
        _Utils_Tuple2("iacute", "\xED"),
        _Utils_Tuple2("ic", "\u2063"),
        _Utils_Tuple2("Icirc", "\xCE"),
        _Utils_Tuple2("icirc", "\xEE"),
        _Utils_Tuple2("Icy", "\u0418"),
        _Utils_Tuple2("icy", "\u0438"),
        _Utils_Tuple2("Idot", "\u0130"),
        _Utils_Tuple2("IEcy", "\u0415"),
        _Utils_Tuple2("iecy", "\u0435"),
        _Utils_Tuple2("iexcl", "\xA1"),
        _Utils_Tuple2("iff", "\u21D4"),
        _Utils_Tuple2("ifr", "\u{1D526}"),
        _Utils_Tuple2("Ifr", "\u2111"),
        _Utils_Tuple2("Igrave", "\xCC"),
        _Utils_Tuple2("igrave", "\xEC"),
        _Utils_Tuple2("ii", "\u2148"),
        _Utils_Tuple2("iiiint", "\u2A0C"),
        _Utils_Tuple2("iiint", "\u222D"),
        _Utils_Tuple2("iinfin", "\u29DC"),
        _Utils_Tuple2("iiota", "\u2129"),
        _Utils_Tuple2("IJlig", "\u0132"),
        _Utils_Tuple2("ijlig", "\u0133"),
        _Utils_Tuple2("Imacr", "\u012A"),
        _Utils_Tuple2("imacr", "\u012B"),
        _Utils_Tuple2("image", "\u2111"),
        _Utils_Tuple2("ImaginaryI", "\u2148"),
        _Utils_Tuple2("imagline", "\u2110"),
        _Utils_Tuple2("imagpart", "\u2111"),
        _Utils_Tuple2("imath", "\u0131"),
        _Utils_Tuple2("Im", "\u2111"),
        _Utils_Tuple2("imof", "\u22B7"),
        _Utils_Tuple2("imped", "\u01B5"),
        _Utils_Tuple2("Implies", "\u21D2"),
        _Utils_Tuple2("incare", "\u2105"),
        _Utils_Tuple2("in", "\u2208"),
        _Utils_Tuple2("infin", "\u221E"),
        _Utils_Tuple2("infintie", "\u29DD"),
        _Utils_Tuple2("inodot", "\u0131"),
        _Utils_Tuple2("intcal", "\u22BA"),
        _Utils_Tuple2("int", "\u222B"),
        _Utils_Tuple2("Int", "\u222C"),
        _Utils_Tuple2("integers", "\u2124"),
        _Utils_Tuple2("Integral", "\u222B"),
        _Utils_Tuple2("intercal", "\u22BA"),
        _Utils_Tuple2("Intersection", "\u22C2"),
        _Utils_Tuple2("intlarhk", "\u2A17"),
        _Utils_Tuple2("intprod", "\u2A3C"),
        _Utils_Tuple2("InvisibleComma", "\u2063"),
        _Utils_Tuple2("InvisibleTimes", "\u2062"),
        _Utils_Tuple2("IOcy", "\u0401"),
        _Utils_Tuple2("iocy", "\u0451"),
        _Utils_Tuple2("Iogon", "\u012E"),
        _Utils_Tuple2("iogon", "\u012F"),
        _Utils_Tuple2("Iopf", "\u{1D540}"),
        _Utils_Tuple2("iopf", "\u{1D55A}"),
        _Utils_Tuple2("Iota", "\u0399"),
        _Utils_Tuple2("iota", "\u03B9"),
        _Utils_Tuple2("iprod", "\u2A3C"),
        _Utils_Tuple2("iquest", "\xBF"),
        _Utils_Tuple2("iscr", "\u{1D4BE}"),
        _Utils_Tuple2("Iscr", "\u2110"),
        _Utils_Tuple2("isin", "\u2208"),
        _Utils_Tuple2("isindot", "\u22F5"),
        _Utils_Tuple2("isinE", "\u22F9"),
        _Utils_Tuple2("isins", "\u22F4"),
        _Utils_Tuple2("isinsv", "\u22F3"),
        _Utils_Tuple2("isinv", "\u2208"),
        _Utils_Tuple2("it", "\u2062"),
        _Utils_Tuple2("Itilde", "\u0128"),
        _Utils_Tuple2("itilde", "\u0129"),
        _Utils_Tuple2("Iukcy", "\u0406"),
        _Utils_Tuple2("iukcy", "\u0456"),
        _Utils_Tuple2("Iuml", "\xCF"),
        _Utils_Tuple2("iuml", "\xEF"),
        _Utils_Tuple2("Jcirc", "\u0134"),
        _Utils_Tuple2("jcirc", "\u0135"),
        _Utils_Tuple2("Jcy", "\u0419"),
        _Utils_Tuple2("jcy", "\u0439"),
        _Utils_Tuple2("Jfr", "\u{1D50D}"),
        _Utils_Tuple2("jfr", "\u{1D527}"),
        _Utils_Tuple2("jmath", "\u0237"),
        _Utils_Tuple2("Jopf", "\u{1D541}"),
        _Utils_Tuple2("jopf", "\u{1D55B}"),
        _Utils_Tuple2("Jscr", "\u{1D4A5}"),
        _Utils_Tuple2("jscr", "\u{1D4BF}"),
        _Utils_Tuple2("Jsercy", "\u0408"),
        _Utils_Tuple2("jsercy", "\u0458"),
        _Utils_Tuple2("Jukcy", "\u0404"),
        _Utils_Tuple2("jukcy", "\u0454"),
        _Utils_Tuple2("Kappa", "\u039A"),
        _Utils_Tuple2("kappa", "\u03BA"),
        _Utils_Tuple2("kappav", "\u03F0"),
        _Utils_Tuple2("Kcedil", "\u0136"),
        _Utils_Tuple2("kcedil", "\u0137"),
        _Utils_Tuple2("Kcy", "\u041A"),
        _Utils_Tuple2("kcy", "\u043A"),
        _Utils_Tuple2("Kfr", "\u{1D50E}"),
        _Utils_Tuple2("kfr", "\u{1D528}"),
        _Utils_Tuple2("kgreen", "\u0138"),
        _Utils_Tuple2("KHcy", "\u0425"),
        _Utils_Tuple2("khcy", "\u0445"),
        _Utils_Tuple2("KJcy", "\u040C"),
        _Utils_Tuple2("kjcy", "\u045C"),
        _Utils_Tuple2("Kopf", "\u{1D542}"),
        _Utils_Tuple2("kopf", "\u{1D55C}"),
        _Utils_Tuple2("Kscr", "\u{1D4A6}"),
        _Utils_Tuple2("kscr", "\u{1D4C0}"),
        _Utils_Tuple2("lAarr", "\u21DA"),
        _Utils_Tuple2("Lacute", "\u0139"),
        _Utils_Tuple2("lacute", "\u013A"),
        _Utils_Tuple2("laemptyv", "\u29B4"),
        _Utils_Tuple2("lagran", "\u2112"),
        _Utils_Tuple2("Lambda", "\u039B"),
        _Utils_Tuple2("lambda", "\u03BB"),
        _Utils_Tuple2("lang", "\u27E8"),
        _Utils_Tuple2("Lang", "\u27EA"),
        _Utils_Tuple2("langd", "\u2991"),
        _Utils_Tuple2("langle", "\u27E8"),
        _Utils_Tuple2("lap", "\u2A85"),
        _Utils_Tuple2("Laplacetrf", "\u2112"),
        _Utils_Tuple2("laquo", "\xAB"),
        _Utils_Tuple2("larrb", "\u21E4"),
        _Utils_Tuple2("larrbfs", "\u291F"),
        _Utils_Tuple2("larr", "\u2190"),
        _Utils_Tuple2("Larr", "\u219E"),
        _Utils_Tuple2("lArr", "\u21D0"),
        _Utils_Tuple2("larrfs", "\u291D"),
        _Utils_Tuple2("larrhk", "\u21A9"),
        _Utils_Tuple2("larrlp", "\u21AB"),
        _Utils_Tuple2("larrpl", "\u2939"),
        _Utils_Tuple2("larrsim", "\u2973"),
        _Utils_Tuple2("larrtl", "\u21A2"),
        _Utils_Tuple2("latail", "\u2919"),
        _Utils_Tuple2("lAtail", "\u291B"),
        _Utils_Tuple2("lat", "\u2AAB"),
        _Utils_Tuple2("late", "\u2AAD"),
        _Utils_Tuple2("lates", "\u2AAD\uFE00"),
        _Utils_Tuple2("lbarr", "\u290C"),
        _Utils_Tuple2("lBarr", "\u290E"),
        _Utils_Tuple2("lbbrk", "\u2772"),
        _Utils_Tuple2("lbrace", "{"),
        _Utils_Tuple2("lbrack", "["),
        _Utils_Tuple2("lbrke", "\u298B"),
        _Utils_Tuple2("lbrksld", "\u298F"),
        _Utils_Tuple2("lbrkslu", "\u298D"),
        _Utils_Tuple2("Lcaron", "\u013D"),
        _Utils_Tuple2("lcaron", "\u013E"),
        _Utils_Tuple2("Lcedil", "\u013B"),
        _Utils_Tuple2("lcedil", "\u013C"),
        _Utils_Tuple2("lceil", "\u2308"),
        _Utils_Tuple2("lcub", "{"),
        _Utils_Tuple2("Lcy", "\u041B"),
        _Utils_Tuple2("lcy", "\u043B"),
        _Utils_Tuple2("ldca", "\u2936"),
        _Utils_Tuple2("ldquo", "\u201C"),
        _Utils_Tuple2("ldquor", "\u201E"),
        _Utils_Tuple2("ldrdhar", "\u2967"),
        _Utils_Tuple2("ldrushar", "\u294B"),
        _Utils_Tuple2("ldsh", "\u21B2"),
        _Utils_Tuple2("le", "\u2264"),
        _Utils_Tuple2("lE", "\u2266"),
        _Utils_Tuple2("LeftAngleBracket", "\u27E8"),
        _Utils_Tuple2("LeftArrowBar", "\u21E4"),
        _Utils_Tuple2("leftarrow", "\u2190"),
        _Utils_Tuple2("LeftArrow", "\u2190"),
        _Utils_Tuple2("Leftarrow", "\u21D0"),
        _Utils_Tuple2("LeftArrowRightArrow", "\u21C6"),
        _Utils_Tuple2("leftarrowtail", "\u21A2"),
        _Utils_Tuple2("LeftCeiling", "\u2308"),
        _Utils_Tuple2("LeftDoubleBracket", "\u27E6"),
        _Utils_Tuple2("LeftDownTeeVector", "\u2961"),
        _Utils_Tuple2("LeftDownVectorBar", "\u2959"),
        _Utils_Tuple2("LeftDownVector", "\u21C3"),
        _Utils_Tuple2("LeftFloor", "\u230A"),
        _Utils_Tuple2("leftharpoondown", "\u21BD"),
        _Utils_Tuple2("leftharpoonup", "\u21BC"),
        _Utils_Tuple2("leftleftarrows", "\u21C7"),
        _Utils_Tuple2("leftrightarrow", "\u2194"),
        _Utils_Tuple2("LeftRightArrow", "\u2194"),
        _Utils_Tuple2("Leftrightarrow", "\u21D4"),
        _Utils_Tuple2("leftrightarrows", "\u21C6"),
        _Utils_Tuple2("leftrightharpoons", "\u21CB"),
        _Utils_Tuple2("leftrightsquigarrow", "\u21AD"),
        _Utils_Tuple2("LeftRightVector", "\u294E"),
        _Utils_Tuple2("LeftTeeArrow", "\u21A4"),
        _Utils_Tuple2("LeftTee", "\u22A3"),
        _Utils_Tuple2("LeftTeeVector", "\u295A"),
        _Utils_Tuple2("leftthreetimes", "\u22CB"),
        _Utils_Tuple2("LeftTriangleBar", "\u29CF"),
        _Utils_Tuple2("LeftTriangle", "\u22B2"),
        _Utils_Tuple2("LeftTriangleEqual", "\u22B4"),
        _Utils_Tuple2("LeftUpDownVector", "\u2951"),
        _Utils_Tuple2("LeftUpTeeVector", "\u2960"),
        _Utils_Tuple2("LeftUpVectorBar", "\u2958"),
        _Utils_Tuple2("LeftUpVector", "\u21BF"),
        _Utils_Tuple2("LeftVectorBar", "\u2952"),
        _Utils_Tuple2("LeftVector", "\u21BC"),
        _Utils_Tuple2("lEg", "\u2A8B"),
        _Utils_Tuple2("leg", "\u22DA"),
        _Utils_Tuple2("leq", "\u2264"),
        _Utils_Tuple2("leqq", "\u2266"),
        _Utils_Tuple2("leqslant", "\u2A7D"),
        _Utils_Tuple2("lescc", "\u2AA8"),
        _Utils_Tuple2("les", "\u2A7D"),
        _Utils_Tuple2("lesdot", "\u2A7F"),
        _Utils_Tuple2("lesdoto", "\u2A81"),
        _Utils_Tuple2("lesdotor", "\u2A83"),
        _Utils_Tuple2("lesg", "\u22DA\uFE00"),
        _Utils_Tuple2("lesges", "\u2A93"),
        _Utils_Tuple2("lessapprox", "\u2A85"),
        _Utils_Tuple2("lessdot", "\u22D6"),
        _Utils_Tuple2("lesseqgtr", "\u22DA"),
        _Utils_Tuple2("lesseqqgtr", "\u2A8B"),
        _Utils_Tuple2("LessEqualGreater", "\u22DA"),
        _Utils_Tuple2("LessFullEqual", "\u2266"),
        _Utils_Tuple2("LessGreater", "\u2276"),
        _Utils_Tuple2("lessgtr", "\u2276"),
        _Utils_Tuple2("LessLess", "\u2AA1"),
        _Utils_Tuple2("lesssim", "\u2272"),
        _Utils_Tuple2("LessSlantEqual", "\u2A7D"),
        _Utils_Tuple2("LessTilde", "\u2272"),
        _Utils_Tuple2("lfisht", "\u297C"),
        _Utils_Tuple2("lfloor", "\u230A"),
        _Utils_Tuple2("Lfr", "\u{1D50F}"),
        _Utils_Tuple2("lfr", "\u{1D529}"),
        _Utils_Tuple2("lg", "\u2276"),
        _Utils_Tuple2("lgE", "\u2A91"),
        _Utils_Tuple2("lHar", "\u2962"),
        _Utils_Tuple2("lhard", "\u21BD"),
        _Utils_Tuple2("lharu", "\u21BC"),
        _Utils_Tuple2("lharul", "\u296A"),
        _Utils_Tuple2("lhblk", "\u2584"),
        _Utils_Tuple2("LJcy", "\u0409"),
        _Utils_Tuple2("ljcy", "\u0459"),
        _Utils_Tuple2("llarr", "\u21C7"),
        _Utils_Tuple2("ll", "\u226A"),
        _Utils_Tuple2("Ll", "\u22D8"),
        _Utils_Tuple2("llcorner", "\u231E"),
        _Utils_Tuple2("Lleftarrow", "\u21DA"),
        _Utils_Tuple2("llhard", "\u296B"),
        _Utils_Tuple2("lltri", "\u25FA"),
        _Utils_Tuple2("Lmidot", "\u013F"),
        _Utils_Tuple2("lmidot", "\u0140"),
        _Utils_Tuple2("lmoustache", "\u23B0"),
        _Utils_Tuple2("lmoust", "\u23B0"),
        _Utils_Tuple2("lnap", "\u2A89"),
        _Utils_Tuple2("lnapprox", "\u2A89"),
        _Utils_Tuple2("lne", "\u2A87"),
        _Utils_Tuple2("lnE", "\u2268"),
        _Utils_Tuple2("lneq", "\u2A87"),
        _Utils_Tuple2("lneqq", "\u2268"),
        _Utils_Tuple2("lnsim", "\u22E6"),
        _Utils_Tuple2("loang", "\u27EC"),
        _Utils_Tuple2("loarr", "\u21FD"),
        _Utils_Tuple2("lobrk", "\u27E6"),
        _Utils_Tuple2("longleftarrow", "\u27F5"),
        _Utils_Tuple2("LongLeftArrow", "\u27F5"),
        _Utils_Tuple2("Longleftarrow", "\u27F8"),
        _Utils_Tuple2("longleftrightarrow", "\u27F7"),
        _Utils_Tuple2("LongLeftRightArrow", "\u27F7"),
        _Utils_Tuple2("Longleftrightarrow", "\u27FA"),
        _Utils_Tuple2("longmapsto", "\u27FC"),
        _Utils_Tuple2("longrightarrow", "\u27F6"),
        _Utils_Tuple2("LongRightArrow", "\u27F6"),
        _Utils_Tuple2("Longrightarrow", "\u27F9"),
        _Utils_Tuple2("looparrowleft", "\u21AB"),
        _Utils_Tuple2("looparrowright", "\u21AC"),
        _Utils_Tuple2("lopar", "\u2985"),
        _Utils_Tuple2("Lopf", "\u{1D543}"),
        _Utils_Tuple2("lopf", "\u{1D55D}"),
        _Utils_Tuple2("loplus", "\u2A2D"),
        _Utils_Tuple2("lotimes", "\u2A34"),
        _Utils_Tuple2("lowast", "\u2217"),
        _Utils_Tuple2("lowbar", "_"),
        _Utils_Tuple2("LowerLeftArrow", "\u2199"),
        _Utils_Tuple2("LowerRightArrow", "\u2198"),
        _Utils_Tuple2("loz", "\u25CA"),
        _Utils_Tuple2("lozenge", "\u25CA"),
        _Utils_Tuple2("lozf", "\u29EB"),
        _Utils_Tuple2("lpar", "("),
        _Utils_Tuple2("lparlt", "\u2993"),
        _Utils_Tuple2("lrarr", "\u21C6"),
        _Utils_Tuple2("lrcorner", "\u231F"),
        _Utils_Tuple2("lrhar", "\u21CB"),
        _Utils_Tuple2("lrhard", "\u296D"),
        _Utils_Tuple2("lrm", "\u200E"),
        _Utils_Tuple2("lrtri", "\u22BF"),
        _Utils_Tuple2("lsaquo", "\u2039"),
        _Utils_Tuple2("lscr", "\u{1D4C1}"),
        _Utils_Tuple2("Lscr", "\u2112"),
        _Utils_Tuple2("lsh", "\u21B0"),
        _Utils_Tuple2("Lsh", "\u21B0"),
        _Utils_Tuple2("lsim", "\u2272"),
        _Utils_Tuple2("lsime", "\u2A8D"),
        _Utils_Tuple2("lsimg", "\u2A8F"),
        _Utils_Tuple2("lsqb", "["),
        _Utils_Tuple2("lsquo", "\u2018"),
        _Utils_Tuple2("lsquor", "\u201A"),
        _Utils_Tuple2("Lstrok", "\u0141"),
        _Utils_Tuple2("lstrok", "\u0142"),
        _Utils_Tuple2("ltcc", "\u2AA6"),
        _Utils_Tuple2("ltcir", "\u2A79"),
        _Utils_Tuple2("lt", "<"),
        _Utils_Tuple2("LT", "<"),
        _Utils_Tuple2("Lt", "\u226A"),
        _Utils_Tuple2("ltdot", "\u22D6"),
        _Utils_Tuple2("lthree", "\u22CB"),
        _Utils_Tuple2("ltimes", "\u22C9"),
        _Utils_Tuple2("ltlarr", "\u2976"),
        _Utils_Tuple2("ltquest", "\u2A7B"),
        _Utils_Tuple2("ltri", "\u25C3"),
        _Utils_Tuple2("ltrie", "\u22B4"),
        _Utils_Tuple2("ltrif", "\u25C2"),
        _Utils_Tuple2("ltrPar", "\u2996"),
        _Utils_Tuple2("lurdshar", "\u294A"),
        _Utils_Tuple2("luruhar", "\u2966"),
        _Utils_Tuple2("lvertneqq", "\u2268\uFE00"),
        _Utils_Tuple2("lvnE", "\u2268\uFE00"),
        _Utils_Tuple2("macr", "\xAF"),
        _Utils_Tuple2("male", "\u2642"),
        _Utils_Tuple2("malt", "\u2720"),
        _Utils_Tuple2("maltese", "\u2720"),
        _Utils_Tuple2("Map", "\u2905"),
        _Utils_Tuple2("map", "\u21A6"),
        _Utils_Tuple2("mapsto", "\u21A6"),
        _Utils_Tuple2("mapstodown", "\u21A7"),
        _Utils_Tuple2("mapstoleft", "\u21A4"),
        _Utils_Tuple2("mapstoup", "\u21A5"),
        _Utils_Tuple2("marker", "\u25AE"),
        _Utils_Tuple2("mcomma", "\u2A29"),
        _Utils_Tuple2("Mcy", "\u041C"),
        _Utils_Tuple2("mcy", "\u043C"),
        _Utils_Tuple2("mdash", "\u2014"),
        _Utils_Tuple2("mDDot", "\u223A"),
        _Utils_Tuple2("measuredangle", "\u2221"),
        _Utils_Tuple2("MediumSpace", "\u205F"),
        _Utils_Tuple2("Mellintrf", "\u2133"),
        _Utils_Tuple2("Mfr", "\u{1D510}"),
        _Utils_Tuple2("mfr", "\u{1D52A}"),
        _Utils_Tuple2("mho", "\u2127"),
        _Utils_Tuple2("micro", "\xB5"),
        _Utils_Tuple2("midast", "*"),
        _Utils_Tuple2("midcir", "\u2AF0"),
        _Utils_Tuple2("mid", "\u2223"),
        _Utils_Tuple2("middot", "\xB7"),
        _Utils_Tuple2("minusb", "\u229F"),
        _Utils_Tuple2("minus", "\u2212"),
        _Utils_Tuple2("minusd", "\u2238"),
        _Utils_Tuple2("minusdu", "\u2A2A"),
        _Utils_Tuple2("MinusPlus", "\u2213"),
        _Utils_Tuple2("mlcp", "\u2ADB"),
        _Utils_Tuple2("mldr", "\u2026"),
        _Utils_Tuple2("mnplus", "\u2213"),
        _Utils_Tuple2("models", "\u22A7"),
        _Utils_Tuple2("Mopf", "\u{1D544}"),
        _Utils_Tuple2("mopf", "\u{1D55E}"),
        _Utils_Tuple2("mp", "\u2213"),
        _Utils_Tuple2("mscr", "\u{1D4C2}"),
        _Utils_Tuple2("Mscr", "\u2133"),
        _Utils_Tuple2("mstpos", "\u223E"),
        _Utils_Tuple2("Mu", "\u039C"),
        _Utils_Tuple2("mu", "\u03BC"),
        _Utils_Tuple2("multimap", "\u22B8"),
        _Utils_Tuple2("mumap", "\u22B8"),
        _Utils_Tuple2("nabla", "\u2207"),
        _Utils_Tuple2("Nacute", "\u0143"),
        _Utils_Tuple2("nacute", "\u0144"),
        _Utils_Tuple2("nang", "\u2220\u20D2"),
        _Utils_Tuple2("nap", "\u2249"),
        _Utils_Tuple2("napE", "\u2A70\u0338"),
        _Utils_Tuple2("napid", "\u224B\u0338"),
        _Utils_Tuple2("napos", "\u0149"),
        _Utils_Tuple2("napprox", "\u2249"),
        _Utils_Tuple2("natural", "\u266E"),
        _Utils_Tuple2("naturals", "\u2115"),
        _Utils_Tuple2("natur", "\u266E"),
        _Utils_Tuple2("nbsp", "\xA0"),
        _Utils_Tuple2("nbump", "\u224E\u0338"),
        _Utils_Tuple2("nbumpe", "\u224F\u0338"),
        _Utils_Tuple2("ncap", "\u2A43"),
        _Utils_Tuple2("Ncaron", "\u0147"),
        _Utils_Tuple2("ncaron", "\u0148"),
        _Utils_Tuple2("Ncedil", "\u0145"),
        _Utils_Tuple2("ncedil", "\u0146"),
        _Utils_Tuple2("ncong", "\u2247"),
        _Utils_Tuple2("ncongdot", "\u2A6D\u0338"),
        _Utils_Tuple2("ncup", "\u2A42"),
        _Utils_Tuple2("Ncy", "\u041D"),
        _Utils_Tuple2("ncy", "\u043D"),
        _Utils_Tuple2("ndash", "\u2013"),
        _Utils_Tuple2("nearhk", "\u2924"),
        _Utils_Tuple2("nearr", "\u2197"),
        _Utils_Tuple2("neArr", "\u21D7"),
        _Utils_Tuple2("nearrow", "\u2197"),
        _Utils_Tuple2("ne", "\u2260"),
        _Utils_Tuple2("nedot", "\u2250\u0338"),
        _Utils_Tuple2("NegativeMediumSpace", "\u200B"),
        _Utils_Tuple2("NegativeThickSpace", "\u200B"),
        _Utils_Tuple2("NegativeThinSpace", "\u200B"),
        _Utils_Tuple2("NegativeVeryThinSpace", "\u200B"),
        _Utils_Tuple2("nequiv", "\u2262"),
        _Utils_Tuple2("nesear", "\u2928"),
        _Utils_Tuple2("nesim", "\u2242\u0338"),
        _Utils_Tuple2("NestedGreaterGreater", "\u226B"),
        _Utils_Tuple2("NestedLessLess", "\u226A"),
        _Utils_Tuple2("NewLine", "\n"),
        _Utils_Tuple2("nexist", "\u2204"),
        _Utils_Tuple2("nexists", "\u2204"),
        _Utils_Tuple2("Nfr", "\u{1D511}"),
        _Utils_Tuple2("nfr", "\u{1D52B}"),
        _Utils_Tuple2("ngE", "\u2267\u0338"),
        _Utils_Tuple2("nge", "\u2271"),
        _Utils_Tuple2("ngeq", "\u2271"),
        _Utils_Tuple2("ngeqq", "\u2267\u0338"),
        _Utils_Tuple2("ngeqslant", "\u2A7E\u0338"),
        _Utils_Tuple2("nges", "\u2A7E\u0338"),
        _Utils_Tuple2("nGg", "\u22D9\u0338"),
        _Utils_Tuple2("ngsim", "\u2275"),
        _Utils_Tuple2("nGt", "\u226B\u20D2"),
        _Utils_Tuple2("ngt", "\u226F"),
        _Utils_Tuple2("ngtr", "\u226F"),
        _Utils_Tuple2("nGtv", "\u226B\u0338"),
        _Utils_Tuple2("nharr", "\u21AE"),
        _Utils_Tuple2("nhArr", "\u21CE"),
        _Utils_Tuple2("nhpar", "\u2AF2"),
        _Utils_Tuple2("ni", "\u220B"),
        _Utils_Tuple2("nis", "\u22FC"),
        _Utils_Tuple2("nisd", "\u22FA"),
        _Utils_Tuple2("niv", "\u220B"),
        _Utils_Tuple2("NJcy", "\u040A"),
        _Utils_Tuple2("njcy", "\u045A"),
        _Utils_Tuple2("nlarr", "\u219A"),
        _Utils_Tuple2("nlArr", "\u21CD"),
        _Utils_Tuple2("nldr", "\u2025"),
        _Utils_Tuple2("nlE", "\u2266\u0338"),
        _Utils_Tuple2("nle", "\u2270"),
        _Utils_Tuple2("nleftarrow", "\u219A"),
        _Utils_Tuple2("nLeftarrow", "\u21CD"),
        _Utils_Tuple2("nleftrightarrow", "\u21AE"),
        _Utils_Tuple2("nLeftrightarrow", "\u21CE"),
        _Utils_Tuple2("nleq", "\u2270"),
        _Utils_Tuple2("nleqq", "\u2266\u0338"),
        _Utils_Tuple2("nleqslant", "\u2A7D\u0338"),
        _Utils_Tuple2("nles", "\u2A7D\u0338"),
        _Utils_Tuple2("nless", "\u226E"),
        _Utils_Tuple2("nLl", "\u22D8\u0338"),
        _Utils_Tuple2("nlsim", "\u2274"),
        _Utils_Tuple2("nLt", "\u226A\u20D2"),
        _Utils_Tuple2("nlt", "\u226E"),
        _Utils_Tuple2("nltri", "\u22EA"),
        _Utils_Tuple2("nltrie", "\u22EC"),
        _Utils_Tuple2("nLtv", "\u226A\u0338"),
        _Utils_Tuple2("nmid", "\u2224"),
        _Utils_Tuple2("NoBreak", "\u2060"),
        _Utils_Tuple2("NonBreakingSpace", "\xA0"),
        _Utils_Tuple2("nopf", "\u{1D55F}"),
        _Utils_Tuple2("Nopf", "\u2115"),
        _Utils_Tuple2("Not", "\u2AEC"),
        _Utils_Tuple2("not", "\xAC"),
        _Utils_Tuple2("NotCongruent", "\u2262"),
        _Utils_Tuple2("NotCupCap", "\u226D"),
        _Utils_Tuple2("NotDoubleVerticalBar", "\u2226"),
        _Utils_Tuple2("NotElement", "\u2209"),
        _Utils_Tuple2("NotEqual", "\u2260"),
        _Utils_Tuple2("NotEqualTilde", "\u2242\u0338"),
        _Utils_Tuple2("NotExists", "\u2204"),
        _Utils_Tuple2("NotGreater", "\u226F"),
        _Utils_Tuple2("NotGreaterEqual", "\u2271"),
        _Utils_Tuple2("NotGreaterFullEqual", "\u2267\u0338"),
        _Utils_Tuple2("NotGreaterGreater", "\u226B\u0338"),
        _Utils_Tuple2("NotGreaterLess", "\u2279"),
        _Utils_Tuple2("NotGreaterSlantEqual", "\u2A7E\u0338"),
        _Utils_Tuple2("NotGreaterTilde", "\u2275"),
        _Utils_Tuple2("NotHumpDownHump", "\u224E\u0338"),
        _Utils_Tuple2("NotHumpEqual", "\u224F\u0338"),
        _Utils_Tuple2("notin", "\u2209"),
        _Utils_Tuple2("notindot", "\u22F5\u0338"),
        _Utils_Tuple2("notinE", "\u22F9\u0338"),
        _Utils_Tuple2("notinva", "\u2209"),
        _Utils_Tuple2("notinvb", "\u22F7"),
        _Utils_Tuple2("notinvc", "\u22F6"),
        _Utils_Tuple2("NotLeftTriangleBar", "\u29CF\u0338"),
        _Utils_Tuple2("NotLeftTriangle", "\u22EA"),
        _Utils_Tuple2("NotLeftTriangleEqual", "\u22EC"),
        _Utils_Tuple2("NotLess", "\u226E"),
        _Utils_Tuple2("NotLessEqual", "\u2270"),
        _Utils_Tuple2("NotLessGreater", "\u2278"),
        _Utils_Tuple2("NotLessLess", "\u226A\u0338"),
        _Utils_Tuple2("NotLessSlantEqual", "\u2A7D\u0338"),
        _Utils_Tuple2("NotLessTilde", "\u2274"),
        _Utils_Tuple2("NotNestedGreaterGreater", "\u2AA2\u0338"),
        _Utils_Tuple2("NotNestedLessLess", "\u2AA1\u0338"),
        _Utils_Tuple2("notni", "\u220C"),
        _Utils_Tuple2("notniva", "\u220C"),
        _Utils_Tuple2("notnivb", "\u22FE"),
        _Utils_Tuple2("notnivc", "\u22FD"),
        _Utils_Tuple2("NotPrecedes", "\u2280"),
        _Utils_Tuple2("NotPrecedesEqual", "\u2AAF\u0338"),
        _Utils_Tuple2("NotPrecedesSlantEqual", "\u22E0"),
        _Utils_Tuple2("NotReverseElement", "\u220C"),
        _Utils_Tuple2("NotRightTriangleBar", "\u29D0\u0338"),
        _Utils_Tuple2("NotRightTriangle", "\u22EB"),
        _Utils_Tuple2("NotRightTriangleEqual", "\u22ED"),
        _Utils_Tuple2("NotSquareSubset", "\u228F\u0338"),
        _Utils_Tuple2("NotSquareSubsetEqual", "\u22E2"),
        _Utils_Tuple2("NotSquareSuperset", "\u2290\u0338"),
        _Utils_Tuple2("NotSquareSupersetEqual", "\u22E3"),
        _Utils_Tuple2("NotSubset", "\u2282\u20D2"),
        _Utils_Tuple2("NotSubsetEqual", "\u2288"),
        _Utils_Tuple2("NotSucceeds", "\u2281"),
        _Utils_Tuple2("NotSucceedsEqual", "\u2AB0\u0338"),
        _Utils_Tuple2("NotSucceedsSlantEqual", "\u22E1"),
        _Utils_Tuple2("NotSucceedsTilde", "\u227F\u0338"),
        _Utils_Tuple2("NotSuperset", "\u2283\u20D2"),
        _Utils_Tuple2("NotSupersetEqual", "\u2289"),
        _Utils_Tuple2("NotTilde", "\u2241"),
        _Utils_Tuple2("NotTildeEqual", "\u2244"),
        _Utils_Tuple2("NotTildeFullEqual", "\u2247"),
        _Utils_Tuple2("NotTildeTilde", "\u2249"),
        _Utils_Tuple2("NotVerticalBar", "\u2224"),
        _Utils_Tuple2("nparallel", "\u2226"),
        _Utils_Tuple2("npar", "\u2226"),
        _Utils_Tuple2("nparsl", "\u2AFD\u20E5"),
        _Utils_Tuple2("npart", "\u2202\u0338"),
        _Utils_Tuple2("npolint", "\u2A14"),
        _Utils_Tuple2("npr", "\u2280"),
        _Utils_Tuple2("nprcue", "\u22E0"),
        _Utils_Tuple2("nprec", "\u2280"),
        _Utils_Tuple2("npreceq", "\u2AAF\u0338"),
        _Utils_Tuple2("npre", "\u2AAF\u0338"),
        _Utils_Tuple2("nrarrc", "\u2933\u0338"),
        _Utils_Tuple2("nrarr", "\u219B"),
        _Utils_Tuple2("nrArr", "\u21CF"),
        _Utils_Tuple2("nrarrw", "\u219D\u0338"),
        _Utils_Tuple2("nrightarrow", "\u219B"),
        _Utils_Tuple2("nRightarrow", "\u21CF"),
        _Utils_Tuple2("nrtri", "\u22EB"),
        _Utils_Tuple2("nrtrie", "\u22ED"),
        _Utils_Tuple2("nsc", "\u2281"),
        _Utils_Tuple2("nsccue", "\u22E1"),
        _Utils_Tuple2("nsce", "\u2AB0\u0338"),
        _Utils_Tuple2("Nscr", "\u{1D4A9}"),
        _Utils_Tuple2("nscr", "\u{1D4C3}"),
        _Utils_Tuple2("nshortmid", "\u2224"),
        _Utils_Tuple2("nshortparallel", "\u2226"),
        _Utils_Tuple2("nsim", "\u2241"),
        _Utils_Tuple2("nsime", "\u2244"),
        _Utils_Tuple2("nsimeq", "\u2244"),
        _Utils_Tuple2("nsmid", "\u2224"),
        _Utils_Tuple2("nspar", "\u2226"),
        _Utils_Tuple2("nsqsube", "\u22E2"),
        _Utils_Tuple2("nsqsupe", "\u22E3"),
        _Utils_Tuple2("nsub", "\u2284"),
        _Utils_Tuple2("nsubE", "\u2AC5\u0338"),
        _Utils_Tuple2("nsube", "\u2288"),
        _Utils_Tuple2("nsubset", "\u2282\u20D2"),
        _Utils_Tuple2("nsubseteq", "\u2288"),
        _Utils_Tuple2("nsubseteqq", "\u2AC5\u0338"),
        _Utils_Tuple2("nsucc", "\u2281"),
        _Utils_Tuple2("nsucceq", "\u2AB0\u0338"),
        _Utils_Tuple2("nsup", "\u2285"),
        _Utils_Tuple2("nsupE", "\u2AC6\u0338"),
        _Utils_Tuple2("nsupe", "\u2289"),
        _Utils_Tuple2("nsupset", "\u2283\u20D2"),
        _Utils_Tuple2("nsupseteq", "\u2289"),
        _Utils_Tuple2("nsupseteqq", "\u2AC6\u0338"),
        _Utils_Tuple2("ntgl", "\u2279"),
        _Utils_Tuple2("Ntilde", "\xD1"),
        _Utils_Tuple2("ntilde", "\xF1"),
        _Utils_Tuple2("ntlg", "\u2278"),
        _Utils_Tuple2("ntriangleleft", "\u22EA"),
        _Utils_Tuple2("ntrianglelefteq", "\u22EC"),
        _Utils_Tuple2("ntriangleright", "\u22EB"),
        _Utils_Tuple2("ntrianglerighteq", "\u22ED"),
        _Utils_Tuple2("Nu", "\u039D"),
        _Utils_Tuple2("nu", "\u03BD"),
        _Utils_Tuple2("num", "#"),
        _Utils_Tuple2("numero", "\u2116"),
        _Utils_Tuple2("numsp", "\u2007"),
        _Utils_Tuple2("nvap", "\u224D\u20D2"),
        _Utils_Tuple2("nvdash", "\u22AC"),
        _Utils_Tuple2("nvDash", "\u22AD"),
        _Utils_Tuple2("nVdash", "\u22AE"),
        _Utils_Tuple2("nVDash", "\u22AF"),
        _Utils_Tuple2("nvge", "\u2265\u20D2"),
        _Utils_Tuple2("nvgt", ">\u20D2"),
        _Utils_Tuple2("nvHarr", "\u2904"),
        _Utils_Tuple2("nvinfin", "\u29DE"),
        _Utils_Tuple2("nvlArr", "\u2902"),
        _Utils_Tuple2("nvle", "\u2264\u20D2"),
        _Utils_Tuple2("nvlt", "<\u20D2"),
        _Utils_Tuple2("nvltrie", "\u22B4\u20D2"),
        _Utils_Tuple2("nvrArr", "\u2903"),
        _Utils_Tuple2("nvrtrie", "\u22B5\u20D2"),
        _Utils_Tuple2("nvsim", "\u223C\u20D2"),
        _Utils_Tuple2("nwarhk", "\u2923"),
        _Utils_Tuple2("nwarr", "\u2196"),
        _Utils_Tuple2("nwArr", "\u21D6"),
        _Utils_Tuple2("nwarrow", "\u2196"),
        _Utils_Tuple2("nwnear", "\u2927"),
        _Utils_Tuple2("Oacute", "\xD3"),
        _Utils_Tuple2("oacute", "\xF3"),
        _Utils_Tuple2("oast", "\u229B"),
        _Utils_Tuple2("Ocirc", "\xD4"),
        _Utils_Tuple2("ocirc", "\xF4"),
        _Utils_Tuple2("ocir", "\u229A"),
        _Utils_Tuple2("Ocy", "\u041E"),
        _Utils_Tuple2("ocy", "\u043E"),
        _Utils_Tuple2("odash", "\u229D"),
        _Utils_Tuple2("Odblac", "\u0150"),
        _Utils_Tuple2("odblac", "\u0151"),
        _Utils_Tuple2("odiv", "\u2A38"),
        _Utils_Tuple2("odot", "\u2299"),
        _Utils_Tuple2("odsold", "\u29BC"),
        _Utils_Tuple2("OElig", "\u0152"),
        _Utils_Tuple2("oelig", "\u0153"),
        _Utils_Tuple2("ofcir", "\u29BF"),
        _Utils_Tuple2("Ofr", "\u{1D512}"),
        _Utils_Tuple2("ofr", "\u{1D52C}"),
        _Utils_Tuple2("ogon", "\u02DB"),
        _Utils_Tuple2("Ograve", "\xD2"),
        _Utils_Tuple2("ograve", "\xF2"),
        _Utils_Tuple2("ogt", "\u29C1"),
        _Utils_Tuple2("ohbar", "\u29B5"),
        _Utils_Tuple2("ohm", "\u03A9"),
        _Utils_Tuple2("oint", "\u222E"),
        _Utils_Tuple2("olarr", "\u21BA"),
        _Utils_Tuple2("olcir", "\u29BE"),
        _Utils_Tuple2("olcross", "\u29BB"),
        _Utils_Tuple2("oline", "\u203E"),
        _Utils_Tuple2("olt", "\u29C0"),
        _Utils_Tuple2("Omacr", "\u014C"),
        _Utils_Tuple2("omacr", "\u014D"),
        _Utils_Tuple2("Omega", "\u03A9"),
        _Utils_Tuple2("omega", "\u03C9"),
        _Utils_Tuple2("Omicron", "\u039F"),
        _Utils_Tuple2("omicron", "\u03BF"),
        _Utils_Tuple2("omid", "\u29B6"),
        _Utils_Tuple2("ominus", "\u2296"),
        _Utils_Tuple2("Oopf", "\u{1D546}"),
        _Utils_Tuple2("oopf", "\u{1D560}"),
        _Utils_Tuple2("opar", "\u29B7"),
        _Utils_Tuple2("OpenCurlyDoubleQuote", "\u201C"),
        _Utils_Tuple2("OpenCurlyQuote", "\u2018"),
        _Utils_Tuple2("operp", "\u29B9"),
        _Utils_Tuple2("oplus", "\u2295"),
        _Utils_Tuple2("orarr", "\u21BB"),
        _Utils_Tuple2("Or", "\u2A54"),
        _Utils_Tuple2("or", "\u2228"),
        _Utils_Tuple2("ord", "\u2A5D"),
        _Utils_Tuple2("order", "\u2134"),
        _Utils_Tuple2("orderof", "\u2134"),
        _Utils_Tuple2("ordf", "\xAA"),
        _Utils_Tuple2("ordm", "\xBA"),
        _Utils_Tuple2("origof", "\u22B6"),
        _Utils_Tuple2("oror", "\u2A56"),
        _Utils_Tuple2("orslope", "\u2A57"),
        _Utils_Tuple2("orv", "\u2A5B"),
        _Utils_Tuple2("oS", "\u24C8"),
        _Utils_Tuple2("Oscr", "\u{1D4AA}"),
        _Utils_Tuple2("oscr", "\u2134"),
        _Utils_Tuple2("Oslash", "\xD8"),
        _Utils_Tuple2("oslash", "\xF8"),
        _Utils_Tuple2("osol", "\u2298"),
        _Utils_Tuple2("Otilde", "\xD5"),
        _Utils_Tuple2("otilde", "\xF5"),
        _Utils_Tuple2("otimesas", "\u2A36"),
        _Utils_Tuple2("Otimes", "\u2A37"),
        _Utils_Tuple2("otimes", "\u2297"),
        _Utils_Tuple2("Ouml", "\xD6"),
        _Utils_Tuple2("ouml", "\xF6"),
        _Utils_Tuple2("ovbar", "\u233D"),
        _Utils_Tuple2("OverBar", "\u203E"),
        _Utils_Tuple2("OverBrace", "\u23DE"),
        _Utils_Tuple2("OverBracket", "\u23B4"),
        _Utils_Tuple2("OverParenthesis", "\u23DC"),
        _Utils_Tuple2("para", "\xB6"),
        _Utils_Tuple2("parallel", "\u2225"),
        _Utils_Tuple2("par", "\u2225"),
        _Utils_Tuple2("parsim", "\u2AF3"),
        _Utils_Tuple2("parsl", "\u2AFD"),
        _Utils_Tuple2("part", "\u2202"),
        _Utils_Tuple2("PartialD", "\u2202"),
        _Utils_Tuple2("Pcy", "\u041F"),
        _Utils_Tuple2("pcy", "\u043F"),
        _Utils_Tuple2("percnt", "%"),
        _Utils_Tuple2("period", "."),
        _Utils_Tuple2("permil", "\u2030"),
        _Utils_Tuple2("perp", "\u22A5"),
        _Utils_Tuple2("pertenk", "\u2031"),
        _Utils_Tuple2("Pfr", "\u{1D513}"),
        _Utils_Tuple2("pfr", "\u{1D52D}"),
        _Utils_Tuple2("Phi", "\u03A6"),
        _Utils_Tuple2("phi", "\u03C6"),
        _Utils_Tuple2("phiv", "\u03D5"),
        _Utils_Tuple2("phmmat", "\u2133"),
        _Utils_Tuple2("phone", "\u260E"),
        _Utils_Tuple2("Pi", "\u03A0"),
        _Utils_Tuple2("pi", "\u03C0"),
        _Utils_Tuple2("pitchfork", "\u22D4"),
        _Utils_Tuple2("piv", "\u03D6"),
        _Utils_Tuple2("planck", "\u210F"),
        _Utils_Tuple2("planckh", "\u210E"),
        _Utils_Tuple2("plankv", "\u210F"),
        _Utils_Tuple2("plusacir", "\u2A23"),
        _Utils_Tuple2("plusb", "\u229E"),
        _Utils_Tuple2("pluscir", "\u2A22"),
        _Utils_Tuple2("plus", "+"),
        _Utils_Tuple2("plusdo", "\u2214"),
        _Utils_Tuple2("plusdu", "\u2A25"),
        _Utils_Tuple2("pluse", "\u2A72"),
        _Utils_Tuple2("PlusMinus", "\xB1"),
        _Utils_Tuple2("plusmn", "\xB1"),
        _Utils_Tuple2("plussim", "\u2A26"),
        _Utils_Tuple2("plustwo", "\u2A27"),
        _Utils_Tuple2("pm", "\xB1"),
        _Utils_Tuple2("Poincareplane", "\u210C"),
        _Utils_Tuple2("pointint", "\u2A15"),
        _Utils_Tuple2("popf", "\u{1D561}"),
        _Utils_Tuple2("Popf", "\u2119"),
        _Utils_Tuple2("pound", "\xA3"),
        _Utils_Tuple2("prap", "\u2AB7"),
        _Utils_Tuple2("Pr", "\u2ABB"),
        _Utils_Tuple2("pr", "\u227A"),
        _Utils_Tuple2("prcue", "\u227C"),
        _Utils_Tuple2("precapprox", "\u2AB7"),
        _Utils_Tuple2("prec", "\u227A"),
        _Utils_Tuple2("preccurlyeq", "\u227C"),
        _Utils_Tuple2("Precedes", "\u227A"),
        _Utils_Tuple2("PrecedesEqual", "\u2AAF"),
        _Utils_Tuple2("PrecedesSlantEqual", "\u227C"),
        _Utils_Tuple2("PrecedesTilde", "\u227E"),
        _Utils_Tuple2("preceq", "\u2AAF"),
        _Utils_Tuple2("precnapprox", "\u2AB9"),
        _Utils_Tuple2("precneqq", "\u2AB5"),
        _Utils_Tuple2("precnsim", "\u22E8"),
        _Utils_Tuple2("pre", "\u2AAF"),
        _Utils_Tuple2("prE", "\u2AB3"),
        _Utils_Tuple2("precsim", "\u227E"),
        _Utils_Tuple2("prime", "\u2032"),
        _Utils_Tuple2("Prime", "\u2033"),
        _Utils_Tuple2("primes", "\u2119"),
        _Utils_Tuple2("prnap", "\u2AB9"),
        _Utils_Tuple2("prnE", "\u2AB5"),
        _Utils_Tuple2("prnsim", "\u22E8"),
        _Utils_Tuple2("prod", "\u220F"),
        _Utils_Tuple2("Product", "\u220F"),
        _Utils_Tuple2("profalar", "\u232E"),
        _Utils_Tuple2("profline", "\u2312"),
        _Utils_Tuple2("profsurf", "\u2313"),
        _Utils_Tuple2("prop", "\u221D"),
        _Utils_Tuple2("Proportional", "\u221D"),
        _Utils_Tuple2("Proportion", "\u2237"),
        _Utils_Tuple2("propto", "\u221D"),
        _Utils_Tuple2("prsim", "\u227E"),
        _Utils_Tuple2("prurel", "\u22B0"),
        _Utils_Tuple2("Pscr", "\u{1D4AB}"),
        _Utils_Tuple2("pscr", "\u{1D4C5}"),
        _Utils_Tuple2("Psi", "\u03A8"),
        _Utils_Tuple2("psi", "\u03C8"),
        _Utils_Tuple2("puncsp", "\u2008"),
        _Utils_Tuple2("Qfr", "\u{1D514}"),
        _Utils_Tuple2("qfr", "\u{1D52E}"),
        _Utils_Tuple2("qint", "\u2A0C"),
        _Utils_Tuple2("qopf", "\u{1D562}"),
        _Utils_Tuple2("Qopf", "\u211A"),
        _Utils_Tuple2("qprime", "\u2057"),
        _Utils_Tuple2("Qscr", "\u{1D4AC}"),
        _Utils_Tuple2("qscr", "\u{1D4C6}"),
        _Utils_Tuple2("quaternions", "\u210D"),
        _Utils_Tuple2("quatint", "\u2A16"),
        _Utils_Tuple2("quest", "?"),
        _Utils_Tuple2("questeq", "\u225F"),
        _Utils_Tuple2("quot", '"'),
        _Utils_Tuple2("QUOT", '"'),
        _Utils_Tuple2("rAarr", "\u21DB"),
        _Utils_Tuple2("race", "\u223D\u0331"),
        _Utils_Tuple2("Racute", "\u0154"),
        _Utils_Tuple2("racute", "\u0155"),
        _Utils_Tuple2("radic", "\u221A"),
        _Utils_Tuple2("raemptyv", "\u29B3"),
        _Utils_Tuple2("rang", "\u27E9"),
        _Utils_Tuple2("Rang", "\u27EB"),
        _Utils_Tuple2("rangd", "\u2992"),
        _Utils_Tuple2("range", "\u29A5"),
        _Utils_Tuple2("rangle", "\u27E9"),
        _Utils_Tuple2("raquo", "\xBB"),
        _Utils_Tuple2("rarrap", "\u2975"),
        _Utils_Tuple2("rarrb", "\u21E5"),
        _Utils_Tuple2("rarrbfs", "\u2920"),
        _Utils_Tuple2("rarrc", "\u2933"),
        _Utils_Tuple2("rarr", "\u2192"),
        _Utils_Tuple2("Rarr", "\u21A0"),
        _Utils_Tuple2("rArr", "\u21D2"),
        _Utils_Tuple2("rarrfs", "\u291E"),
        _Utils_Tuple2("rarrhk", "\u21AA"),
        _Utils_Tuple2("rarrlp", "\u21AC"),
        _Utils_Tuple2("rarrpl", "\u2945"),
        _Utils_Tuple2("rarrsim", "\u2974"),
        _Utils_Tuple2("Rarrtl", "\u2916"),
        _Utils_Tuple2("rarrtl", "\u21A3"),
        _Utils_Tuple2("rarrw", "\u219D"),
        _Utils_Tuple2("ratail", "\u291A"),
        _Utils_Tuple2("rAtail", "\u291C"),
        _Utils_Tuple2("ratio", "\u2236"),
        _Utils_Tuple2("rationals", "\u211A"),
        _Utils_Tuple2("rbarr", "\u290D"),
        _Utils_Tuple2("rBarr", "\u290F"),
        _Utils_Tuple2("RBarr", "\u2910"),
        _Utils_Tuple2("rbbrk", "\u2773"),
        _Utils_Tuple2("rbrace", "}"),
        _Utils_Tuple2("rbrack", "]"),
        _Utils_Tuple2("rbrke", "\u298C"),
        _Utils_Tuple2("rbrksld", "\u298E"),
        _Utils_Tuple2("rbrkslu", "\u2990"),
        _Utils_Tuple2("Rcaron", "\u0158"),
        _Utils_Tuple2("rcaron", "\u0159"),
        _Utils_Tuple2("Rcedil", "\u0156"),
        _Utils_Tuple2("rcedil", "\u0157"),
        _Utils_Tuple2("rceil", "\u2309"),
        _Utils_Tuple2("rcub", "}"),
        _Utils_Tuple2("Rcy", "\u0420"),
        _Utils_Tuple2("rcy", "\u0440"),
        _Utils_Tuple2("rdca", "\u2937"),
        _Utils_Tuple2("rdldhar", "\u2969"),
        _Utils_Tuple2("rdquo", "\u201D"),
        _Utils_Tuple2("rdquor", "\u201D"),
        _Utils_Tuple2("rdsh", "\u21B3"),
        _Utils_Tuple2("real", "\u211C"),
        _Utils_Tuple2("realine", "\u211B"),
        _Utils_Tuple2("realpart", "\u211C"),
        _Utils_Tuple2("reals", "\u211D"),
        _Utils_Tuple2("Re", "\u211C"),
        _Utils_Tuple2("rect", "\u25AD"),
        _Utils_Tuple2("reg", "\xAE"),
        _Utils_Tuple2("REG", "\xAE"),
        _Utils_Tuple2("ReverseElement", "\u220B"),
        _Utils_Tuple2("ReverseEquilibrium", "\u21CB"),
        _Utils_Tuple2("ReverseUpEquilibrium", "\u296F"),
        _Utils_Tuple2("rfisht", "\u297D"),
        _Utils_Tuple2("rfloor", "\u230B"),
        _Utils_Tuple2("rfr", "\u{1D52F}"),
        _Utils_Tuple2("Rfr", "\u211C"),
        _Utils_Tuple2("rHar", "\u2964"),
        _Utils_Tuple2("rhard", "\u21C1"),
        _Utils_Tuple2("rharu", "\u21C0"),
        _Utils_Tuple2("rharul", "\u296C"),
        _Utils_Tuple2("Rho", "\u03A1"),
        _Utils_Tuple2("rho", "\u03C1"),
        _Utils_Tuple2("rhov", "\u03F1"),
        _Utils_Tuple2("RightAngleBracket", "\u27E9"),
        _Utils_Tuple2("RightArrowBar", "\u21E5"),
        _Utils_Tuple2("rightarrow", "\u2192"),
        _Utils_Tuple2("RightArrow", "\u2192"),
        _Utils_Tuple2("Rightarrow", "\u21D2"),
        _Utils_Tuple2("RightArrowLeftArrow", "\u21C4"),
        _Utils_Tuple2("rightarrowtail", "\u21A3"),
        _Utils_Tuple2("RightCeiling", "\u2309"),
        _Utils_Tuple2("RightDoubleBracket", "\u27E7"),
        _Utils_Tuple2("RightDownTeeVector", "\u295D"),
        _Utils_Tuple2("RightDownVectorBar", "\u2955"),
        _Utils_Tuple2("RightDownVector", "\u21C2"),
        _Utils_Tuple2("RightFloor", "\u230B"),
        _Utils_Tuple2("rightharpoondown", "\u21C1"),
        _Utils_Tuple2("rightharpoonup", "\u21C0"),
        _Utils_Tuple2("rightleftarrows", "\u21C4"),
        _Utils_Tuple2("rightleftharpoons", "\u21CC"),
        _Utils_Tuple2("rightrightarrows", "\u21C9"),
        _Utils_Tuple2("rightsquigarrow", "\u219D"),
        _Utils_Tuple2("RightTeeArrow", "\u21A6"),
        _Utils_Tuple2("RightTee", "\u22A2"),
        _Utils_Tuple2("RightTeeVector", "\u295B"),
        _Utils_Tuple2("rightthreetimes", "\u22CC"),
        _Utils_Tuple2("RightTriangleBar", "\u29D0"),
        _Utils_Tuple2("RightTriangle", "\u22B3"),
        _Utils_Tuple2("RightTriangleEqual", "\u22B5"),
        _Utils_Tuple2("RightUpDownVector", "\u294F"),
        _Utils_Tuple2("RightUpTeeVector", "\u295C"),
        _Utils_Tuple2("RightUpVectorBar", "\u2954"),
        _Utils_Tuple2("RightUpVector", "\u21BE"),
        _Utils_Tuple2("RightVectorBar", "\u2953"),
        _Utils_Tuple2("RightVector", "\u21C0"),
        _Utils_Tuple2("ring", "\u02DA"),
        _Utils_Tuple2("risingdotseq", "\u2253"),
        _Utils_Tuple2("rlarr", "\u21C4"),
        _Utils_Tuple2("rlhar", "\u21CC"),
        _Utils_Tuple2("rlm", "\u200F"),
        _Utils_Tuple2("rmoustache", "\u23B1"),
        _Utils_Tuple2("rmoust", "\u23B1"),
        _Utils_Tuple2("rnmid", "\u2AEE"),
        _Utils_Tuple2("roang", "\u27ED"),
        _Utils_Tuple2("roarr", "\u21FE"),
        _Utils_Tuple2("robrk", "\u27E7"),
        _Utils_Tuple2("ropar", "\u2986"),
        _Utils_Tuple2("ropf", "\u{1D563}"),
        _Utils_Tuple2("Ropf", "\u211D"),
        _Utils_Tuple2("roplus", "\u2A2E"),
        _Utils_Tuple2("rotimes", "\u2A35"),
        _Utils_Tuple2("RoundImplies", "\u2970"),
        _Utils_Tuple2("rpar", ")"),
        _Utils_Tuple2("rpargt", "\u2994"),
        _Utils_Tuple2("rppolint", "\u2A12"),
        _Utils_Tuple2("rrarr", "\u21C9"),
        _Utils_Tuple2("Rrightarrow", "\u21DB"),
        _Utils_Tuple2("rsaquo", "\u203A"),
        _Utils_Tuple2("rscr", "\u{1D4C7}"),
        _Utils_Tuple2("Rscr", "\u211B"),
        _Utils_Tuple2("rsh", "\u21B1"),
        _Utils_Tuple2("Rsh", "\u21B1"),
        _Utils_Tuple2("rsqb", "]"),
        _Utils_Tuple2("rsquo", "\u2019"),
        _Utils_Tuple2("rsquor", "\u2019"),
        _Utils_Tuple2("rthree", "\u22CC"),
        _Utils_Tuple2("rtimes", "\u22CA"),
        _Utils_Tuple2("rtri", "\u25B9"),
        _Utils_Tuple2("rtrie", "\u22B5"),
        _Utils_Tuple2("rtrif", "\u25B8"),
        _Utils_Tuple2("rtriltri", "\u29CE"),
        _Utils_Tuple2("RuleDelayed", "\u29F4"),
        _Utils_Tuple2("ruluhar", "\u2968"),
        _Utils_Tuple2("rx", "\u211E"),
        _Utils_Tuple2("Sacute", "\u015A"),
        _Utils_Tuple2("sacute", "\u015B"),
        _Utils_Tuple2("sbquo", "\u201A"),
        _Utils_Tuple2("scap", "\u2AB8"),
        _Utils_Tuple2("Scaron", "\u0160"),
        _Utils_Tuple2("scaron", "\u0161"),
        _Utils_Tuple2("Sc", "\u2ABC"),
        _Utils_Tuple2("sc", "\u227B"),
        _Utils_Tuple2("sccue", "\u227D"),
        _Utils_Tuple2("sce", "\u2AB0"),
        _Utils_Tuple2("scE", "\u2AB4"),
        _Utils_Tuple2("Scedil", "\u015E"),
        _Utils_Tuple2("scedil", "\u015F"),
        _Utils_Tuple2("Scirc", "\u015C"),
        _Utils_Tuple2("scirc", "\u015D"),
        _Utils_Tuple2("scnap", "\u2ABA"),
        _Utils_Tuple2("scnE", "\u2AB6"),
        _Utils_Tuple2("scnsim", "\u22E9"),
        _Utils_Tuple2("scpolint", "\u2A13"),
        _Utils_Tuple2("scsim", "\u227F"),
        _Utils_Tuple2("Scy", "\u0421"),
        _Utils_Tuple2("scy", "\u0441"),
        _Utils_Tuple2("sdotb", "\u22A1"),
        _Utils_Tuple2("sdot", "\u22C5"),
        _Utils_Tuple2("sdote", "\u2A66"),
        _Utils_Tuple2("searhk", "\u2925"),
        _Utils_Tuple2("searr", "\u2198"),
        _Utils_Tuple2("seArr", "\u21D8"),
        _Utils_Tuple2("searrow", "\u2198"),
        _Utils_Tuple2("sect", "\xA7"),
        _Utils_Tuple2("semi", ";"),
        _Utils_Tuple2("seswar", "\u2929"),
        _Utils_Tuple2("setminus", "\u2216"),
        _Utils_Tuple2("setmn", "\u2216"),
        _Utils_Tuple2("sext", "\u2736"),
        _Utils_Tuple2("Sfr", "\u{1D516}"),
        _Utils_Tuple2("sfr", "\u{1D530}"),
        _Utils_Tuple2("sfrown", "\u2322"),
        _Utils_Tuple2("sharp", "\u266F"),
        _Utils_Tuple2("SHCHcy", "\u0429"),
        _Utils_Tuple2("shchcy", "\u0449"),
        _Utils_Tuple2("SHcy", "\u0428"),
        _Utils_Tuple2("shcy", "\u0448"),
        _Utils_Tuple2("ShortDownArrow", "\u2193"),
        _Utils_Tuple2("ShortLeftArrow", "\u2190"),
        _Utils_Tuple2("shortmid", "\u2223"),
        _Utils_Tuple2("shortparallel", "\u2225"),
        _Utils_Tuple2("ShortRightArrow", "\u2192"),
        _Utils_Tuple2("ShortUpArrow", "\u2191"),
        _Utils_Tuple2("shy", "\xAD"),
        _Utils_Tuple2("Sigma", "\u03A3"),
        _Utils_Tuple2("sigma", "\u03C3"),
        _Utils_Tuple2("sigmaf", "\u03C2"),
        _Utils_Tuple2("sigmav", "\u03C2"),
        _Utils_Tuple2("sim", "\u223C"),
        _Utils_Tuple2("simdot", "\u2A6A"),
        _Utils_Tuple2("sime", "\u2243"),
        _Utils_Tuple2("simeq", "\u2243"),
        _Utils_Tuple2("simg", "\u2A9E"),
        _Utils_Tuple2("simgE", "\u2AA0"),
        _Utils_Tuple2("siml", "\u2A9D"),
        _Utils_Tuple2("simlE", "\u2A9F"),
        _Utils_Tuple2("simne", "\u2246"),
        _Utils_Tuple2("simplus", "\u2A24"),
        _Utils_Tuple2("simrarr", "\u2972"),
        _Utils_Tuple2("slarr", "\u2190"),
        _Utils_Tuple2("SmallCircle", "\u2218"),
        _Utils_Tuple2("smallsetminus", "\u2216"),
        _Utils_Tuple2("smashp", "\u2A33"),
        _Utils_Tuple2("smeparsl", "\u29E4"),
        _Utils_Tuple2("smid", "\u2223"),
        _Utils_Tuple2("smile", "\u2323"),
        _Utils_Tuple2("smt", "\u2AAA"),
        _Utils_Tuple2("smte", "\u2AAC"),
        _Utils_Tuple2("smtes", "\u2AAC\uFE00"),
        _Utils_Tuple2("SOFTcy", "\u042C"),
        _Utils_Tuple2("softcy", "\u044C"),
        _Utils_Tuple2("solbar", "\u233F"),
        _Utils_Tuple2("solb", "\u29C4"),
        _Utils_Tuple2("sol", "/"),
        _Utils_Tuple2("Sopf", "\u{1D54A}"),
        _Utils_Tuple2("sopf", "\u{1D564}"),
        _Utils_Tuple2("spades", "\u2660"),
        _Utils_Tuple2("spadesuit", "\u2660"),
        _Utils_Tuple2("spar", "\u2225"),
        _Utils_Tuple2("sqcap", "\u2293"),
        _Utils_Tuple2("sqcaps", "\u2293\uFE00"),
        _Utils_Tuple2("sqcup", "\u2294"),
        _Utils_Tuple2("sqcups", "\u2294\uFE00"),
        _Utils_Tuple2("Sqrt", "\u221A"),
        _Utils_Tuple2("sqsub", "\u228F"),
        _Utils_Tuple2("sqsube", "\u2291"),
        _Utils_Tuple2("sqsubset", "\u228F"),
        _Utils_Tuple2("sqsubseteq", "\u2291"),
        _Utils_Tuple2("sqsup", "\u2290"),
        _Utils_Tuple2("sqsupe", "\u2292"),
        _Utils_Tuple2("sqsupset", "\u2290"),
        _Utils_Tuple2("sqsupseteq", "\u2292"),
        _Utils_Tuple2("square", "\u25A1"),
        _Utils_Tuple2("Square", "\u25A1"),
        _Utils_Tuple2("SquareIntersection", "\u2293"),
        _Utils_Tuple2("SquareSubset", "\u228F"),
        _Utils_Tuple2("SquareSubsetEqual", "\u2291"),
        _Utils_Tuple2("SquareSuperset", "\u2290"),
        _Utils_Tuple2("SquareSupersetEqual", "\u2292"),
        _Utils_Tuple2("SquareUnion", "\u2294"),
        _Utils_Tuple2("squarf", "\u25AA"),
        _Utils_Tuple2("squ", "\u25A1"),
        _Utils_Tuple2("squf", "\u25AA"),
        _Utils_Tuple2("srarr", "\u2192"),
        _Utils_Tuple2("Sscr", "\u{1D4AE}"),
        _Utils_Tuple2("sscr", "\u{1D4C8}"),
        _Utils_Tuple2("ssetmn", "\u2216"),
        _Utils_Tuple2("ssmile", "\u2323"),
        _Utils_Tuple2("sstarf", "\u22C6"),
        _Utils_Tuple2("Star", "\u22C6"),
        _Utils_Tuple2("star", "\u2606"),
        _Utils_Tuple2("starf", "\u2605"),
        _Utils_Tuple2("straightepsilon", "\u03F5"),
        _Utils_Tuple2("straightphi", "\u03D5"),
        _Utils_Tuple2("strns", "\xAF"),
        _Utils_Tuple2("sub", "\u2282"),
        _Utils_Tuple2("Sub", "\u22D0"),
        _Utils_Tuple2("subdot", "\u2ABD"),
        _Utils_Tuple2("subE", "\u2AC5"),
        _Utils_Tuple2("sube", "\u2286"),
        _Utils_Tuple2("subedot", "\u2AC3"),
        _Utils_Tuple2("submult", "\u2AC1"),
        _Utils_Tuple2("subnE", "\u2ACB"),
        _Utils_Tuple2("subne", "\u228A"),
        _Utils_Tuple2("subplus", "\u2ABF"),
        _Utils_Tuple2("subrarr", "\u2979"),
        _Utils_Tuple2("subset", "\u2282"),
        _Utils_Tuple2("Subset", "\u22D0"),
        _Utils_Tuple2("subseteq", "\u2286"),
        _Utils_Tuple2("subseteqq", "\u2AC5"),
        _Utils_Tuple2("SubsetEqual", "\u2286"),
        _Utils_Tuple2("subsetneq", "\u228A"),
        _Utils_Tuple2("subsetneqq", "\u2ACB"),
        _Utils_Tuple2("subsim", "\u2AC7"),
        _Utils_Tuple2("subsub", "\u2AD5"),
        _Utils_Tuple2("subsup", "\u2AD3"),
        _Utils_Tuple2("succapprox", "\u2AB8"),
        _Utils_Tuple2("succ", "\u227B"),
        _Utils_Tuple2("succcurlyeq", "\u227D"),
        _Utils_Tuple2("Succeeds", "\u227B"),
        _Utils_Tuple2("SucceedsEqual", "\u2AB0"),
        _Utils_Tuple2("SucceedsSlantEqual", "\u227D"),
        _Utils_Tuple2("SucceedsTilde", "\u227F"),
        _Utils_Tuple2("succeq", "\u2AB0"),
        _Utils_Tuple2("succnapprox", "\u2ABA"),
        _Utils_Tuple2("succneqq", "\u2AB6"),
        _Utils_Tuple2("succnsim", "\u22E9"),
        _Utils_Tuple2("succsim", "\u227F"),
        _Utils_Tuple2("SuchThat", "\u220B"),
        _Utils_Tuple2("sum", "\u2211"),
        _Utils_Tuple2("Sum", "\u2211"),
        _Utils_Tuple2("sung", "\u266A"),
        _Utils_Tuple2("sup1", "\xB9"),
        _Utils_Tuple2("sup2", "\xB2"),
        _Utils_Tuple2("sup3", "\xB3"),
        _Utils_Tuple2("sup", "\u2283"),
        _Utils_Tuple2("Sup", "\u22D1"),
        _Utils_Tuple2("supdot", "\u2ABE"),
        _Utils_Tuple2("supdsub", "\u2AD8"),
        _Utils_Tuple2("supE", "\u2AC6"),
        _Utils_Tuple2("supe", "\u2287"),
        _Utils_Tuple2("supedot", "\u2AC4"),
        _Utils_Tuple2("Superset", "\u2283"),
        _Utils_Tuple2("SupersetEqual", "\u2287"),
        _Utils_Tuple2("suphsol", "\u27C9"),
        _Utils_Tuple2("suphsub", "\u2AD7"),
        _Utils_Tuple2("suplarr", "\u297B"),
        _Utils_Tuple2("supmult", "\u2AC2"),
        _Utils_Tuple2("supnE", "\u2ACC"),
        _Utils_Tuple2("supne", "\u228B"),
        _Utils_Tuple2("supplus", "\u2AC0"),
        _Utils_Tuple2("supset", "\u2283"),
        _Utils_Tuple2("Supset", "\u22D1"),
        _Utils_Tuple2("supseteq", "\u2287"),
        _Utils_Tuple2("supseteqq", "\u2AC6"),
        _Utils_Tuple2("supsetneq", "\u228B"),
        _Utils_Tuple2("supsetneqq", "\u2ACC"),
        _Utils_Tuple2("supsim", "\u2AC8"),
        _Utils_Tuple2("supsub", "\u2AD4"),
        _Utils_Tuple2("supsup", "\u2AD6"),
        _Utils_Tuple2("swarhk", "\u2926"),
        _Utils_Tuple2("swarr", "\u2199"),
        _Utils_Tuple2("swArr", "\u21D9"),
        _Utils_Tuple2("swarrow", "\u2199"),
        _Utils_Tuple2("swnwar", "\u292A"),
        _Utils_Tuple2("szlig", "\xDF"),
        _Utils_Tuple2("Tab", "	"),
        _Utils_Tuple2("target", "\u2316"),
        _Utils_Tuple2("Tau", "\u03A4"),
        _Utils_Tuple2("tau", "\u03C4"),
        _Utils_Tuple2("tbrk", "\u23B4"),
        _Utils_Tuple2("Tcaron", "\u0164"),
        _Utils_Tuple2("tcaron", "\u0165"),
        _Utils_Tuple2("Tcedil", "\u0162"),
        _Utils_Tuple2("tcedil", "\u0163"),
        _Utils_Tuple2("Tcy", "\u0422"),
        _Utils_Tuple2("tcy", "\u0442"),
        _Utils_Tuple2("tdot", "\u20DB"),
        _Utils_Tuple2("telrec", "\u2315"),
        _Utils_Tuple2("Tfr", "\u{1D517}"),
        _Utils_Tuple2("tfr", "\u{1D531}"),
        _Utils_Tuple2("there4", "\u2234"),
        _Utils_Tuple2("therefore", "\u2234"),
        _Utils_Tuple2("Therefore", "\u2234"),
        _Utils_Tuple2("Theta", "\u0398"),
        _Utils_Tuple2("theta", "\u03B8"),
        _Utils_Tuple2("thetasym", "\u03D1"),
        _Utils_Tuple2("thetav", "\u03D1"),
        _Utils_Tuple2("thickapprox", "\u2248"),
        _Utils_Tuple2("thicksim", "\u223C"),
        _Utils_Tuple2("ThickSpace", "\u205F\u200A"),
        _Utils_Tuple2("ThinSpace", "\u2009"),
        _Utils_Tuple2("thinsp", "\u2009"),
        _Utils_Tuple2("thkap", "\u2248"),
        _Utils_Tuple2("thksim", "\u223C"),
        _Utils_Tuple2("THORN", "\xDE"),
        _Utils_Tuple2("thorn", "\xFE"),
        _Utils_Tuple2("tilde", "\u02DC"),
        _Utils_Tuple2("Tilde", "\u223C"),
        _Utils_Tuple2("TildeEqual", "\u2243"),
        _Utils_Tuple2("TildeFullEqual", "\u2245"),
        _Utils_Tuple2("TildeTilde", "\u2248"),
        _Utils_Tuple2("timesbar", "\u2A31"),
        _Utils_Tuple2("timesb", "\u22A0"),
        _Utils_Tuple2("times", "\xD7"),
        _Utils_Tuple2("timesd", "\u2A30"),
        _Utils_Tuple2("tint", "\u222D"),
        _Utils_Tuple2("toea", "\u2928"),
        _Utils_Tuple2("topbot", "\u2336"),
        _Utils_Tuple2("topcir", "\u2AF1"),
        _Utils_Tuple2("top", "\u22A4"),
        _Utils_Tuple2("Topf", "\u{1D54B}"),
        _Utils_Tuple2("topf", "\u{1D565}"),
        _Utils_Tuple2("topfork", "\u2ADA"),
        _Utils_Tuple2("tosa", "\u2929"),
        _Utils_Tuple2("tprime", "\u2034"),
        _Utils_Tuple2("trade", "\u2122"),
        _Utils_Tuple2("TRADE", "\u2122"),
        _Utils_Tuple2("triangle", "\u25B5"),
        _Utils_Tuple2("triangledown", "\u25BF"),
        _Utils_Tuple2("triangleleft", "\u25C3"),
        _Utils_Tuple2("trianglelefteq", "\u22B4"),
        _Utils_Tuple2("triangleq", "\u225C"),
        _Utils_Tuple2("triangleright", "\u25B9"),
        _Utils_Tuple2("trianglerighteq", "\u22B5"),
        _Utils_Tuple2("tridot", "\u25EC"),
        _Utils_Tuple2("trie", "\u225C"),
        _Utils_Tuple2("triminus", "\u2A3A"),
        _Utils_Tuple2("TripleDot", "\u20DB"),
        _Utils_Tuple2("triplus", "\u2A39"),
        _Utils_Tuple2("trisb", "\u29CD"),
        _Utils_Tuple2("tritime", "\u2A3B"),
        _Utils_Tuple2("trpezium", "\u23E2"),
        _Utils_Tuple2("Tscr", "\u{1D4AF}"),
        _Utils_Tuple2("tscr", "\u{1D4C9}"),
        _Utils_Tuple2("TScy", "\u0426"),
        _Utils_Tuple2("tscy", "\u0446"),
        _Utils_Tuple2("TSHcy", "\u040B"),
        _Utils_Tuple2("tshcy", "\u045B"),
        _Utils_Tuple2("Tstrok", "\u0166"),
        _Utils_Tuple2("tstrok", "\u0167"),
        _Utils_Tuple2("twixt", "\u226C"),
        _Utils_Tuple2("twoheadleftarrow", "\u219E"),
        _Utils_Tuple2("twoheadrightarrow", "\u21A0"),
        _Utils_Tuple2("Uacute", "\xDA"),
        _Utils_Tuple2("uacute", "\xFA"),
        _Utils_Tuple2("uarr", "\u2191"),
        _Utils_Tuple2("Uarr", "\u219F"),
        _Utils_Tuple2("uArr", "\u21D1"),
        _Utils_Tuple2("Uarrocir", "\u2949"),
        _Utils_Tuple2("Ubrcy", "\u040E"),
        _Utils_Tuple2("ubrcy", "\u045E"),
        _Utils_Tuple2("Ubreve", "\u016C"),
        _Utils_Tuple2("ubreve", "\u016D"),
        _Utils_Tuple2("Ucirc", "\xDB"),
        _Utils_Tuple2("ucirc", "\xFB"),
        _Utils_Tuple2("Ucy", "\u0423"),
        _Utils_Tuple2("ucy", "\u0443"),
        _Utils_Tuple2("udarr", "\u21C5"),
        _Utils_Tuple2("Udblac", "\u0170"),
        _Utils_Tuple2("udblac", "\u0171"),
        _Utils_Tuple2("udhar", "\u296E"),
        _Utils_Tuple2("ufisht", "\u297E"),
        _Utils_Tuple2("Ufr", "\u{1D518}"),
        _Utils_Tuple2("ufr", "\u{1D532}"),
        _Utils_Tuple2("Ugrave", "\xD9"),
        _Utils_Tuple2("ugrave", "\xF9"),
        _Utils_Tuple2("uHar", "\u2963"),
        _Utils_Tuple2("uharl", "\u21BF"),
        _Utils_Tuple2("uharr", "\u21BE"),
        _Utils_Tuple2("uhblk", "\u2580"),
        _Utils_Tuple2("ulcorn", "\u231C"),
        _Utils_Tuple2("ulcorner", "\u231C"),
        _Utils_Tuple2("ulcrop", "\u230F"),
        _Utils_Tuple2("ultri", "\u25F8"),
        _Utils_Tuple2("Umacr", "\u016A"),
        _Utils_Tuple2("umacr", "\u016B"),
        _Utils_Tuple2("uml", "\xA8"),
        _Utils_Tuple2("UnderBar", "_"),
        _Utils_Tuple2("UnderBrace", "\u23DF"),
        _Utils_Tuple2("UnderBracket", "\u23B5"),
        _Utils_Tuple2("UnderParenthesis", "\u23DD"),
        _Utils_Tuple2("Union", "\u22C3"),
        _Utils_Tuple2("UnionPlus", "\u228E"),
        _Utils_Tuple2("Uogon", "\u0172"),
        _Utils_Tuple2("uogon", "\u0173"),
        _Utils_Tuple2("Uopf", "\u{1D54C}"),
        _Utils_Tuple2("uopf", "\u{1D566}"),
        _Utils_Tuple2("UpArrowBar", "\u2912"),
        _Utils_Tuple2("uparrow", "\u2191"),
        _Utils_Tuple2("UpArrow", "\u2191"),
        _Utils_Tuple2("Uparrow", "\u21D1"),
        _Utils_Tuple2("UpArrowDownArrow", "\u21C5"),
        _Utils_Tuple2("updownarrow", "\u2195"),
        _Utils_Tuple2("UpDownArrow", "\u2195"),
        _Utils_Tuple2("Updownarrow", "\u21D5"),
        _Utils_Tuple2("UpEquilibrium", "\u296E"),
        _Utils_Tuple2("upharpoonleft", "\u21BF"),
        _Utils_Tuple2("upharpoonright", "\u21BE"),
        _Utils_Tuple2("uplus", "\u228E"),
        _Utils_Tuple2("UpperLeftArrow", "\u2196"),
        _Utils_Tuple2("UpperRightArrow", "\u2197"),
        _Utils_Tuple2("upsi", "\u03C5"),
        _Utils_Tuple2("Upsi", "\u03D2"),
        _Utils_Tuple2("upsih", "\u03D2"),
        _Utils_Tuple2("Upsilon", "\u03A5"),
        _Utils_Tuple2("upsilon", "\u03C5"),
        _Utils_Tuple2("UpTeeArrow", "\u21A5"),
        _Utils_Tuple2("UpTee", "\u22A5"),
        _Utils_Tuple2("upuparrows", "\u21C8"),
        _Utils_Tuple2("urcorn", "\u231D"),
        _Utils_Tuple2("urcorner", "\u231D"),
        _Utils_Tuple2("urcrop", "\u230E"),
        _Utils_Tuple2("Uring", "\u016E"),
        _Utils_Tuple2("uring", "\u016F"),
        _Utils_Tuple2("urtri", "\u25F9"),
        _Utils_Tuple2("Uscr", "\u{1D4B0}"),
        _Utils_Tuple2("uscr", "\u{1D4CA}"),
        _Utils_Tuple2("utdot", "\u22F0"),
        _Utils_Tuple2("Utilde", "\u0168"),
        _Utils_Tuple2("utilde", "\u0169"),
        _Utils_Tuple2("utri", "\u25B5"),
        _Utils_Tuple2("utrif", "\u25B4"),
        _Utils_Tuple2("uuarr", "\u21C8"),
        _Utils_Tuple2("Uuml", "\xDC"),
        _Utils_Tuple2("uuml", "\xFC"),
        _Utils_Tuple2("uwangle", "\u29A7"),
        _Utils_Tuple2("vangrt", "\u299C"),
        _Utils_Tuple2("varepsilon", "\u03F5"),
        _Utils_Tuple2("varkappa", "\u03F0"),
        _Utils_Tuple2("varnothing", "\u2205"),
        _Utils_Tuple2("varphi", "\u03D5"),
        _Utils_Tuple2("varpi", "\u03D6"),
        _Utils_Tuple2("varpropto", "\u221D"),
        _Utils_Tuple2("varr", "\u2195"),
        _Utils_Tuple2("vArr", "\u21D5"),
        _Utils_Tuple2("varrho", "\u03F1"),
        _Utils_Tuple2("varsigma", "\u03C2"),
        _Utils_Tuple2("varsubsetneq", "\u228A\uFE00"),
        _Utils_Tuple2("varsubsetneqq", "\u2ACB\uFE00"),
        _Utils_Tuple2("varsupsetneq", "\u228B\uFE00"),
        _Utils_Tuple2("varsupsetneqq", "\u2ACC\uFE00"),
        _Utils_Tuple2("vartheta", "\u03D1"),
        _Utils_Tuple2("vartriangleleft", "\u22B2"),
        _Utils_Tuple2("vartriangleright", "\u22B3"),
        _Utils_Tuple2("vBar", "\u2AE8"),
        _Utils_Tuple2("Vbar", "\u2AEB"),
        _Utils_Tuple2("vBarv", "\u2AE9"),
        _Utils_Tuple2("Vcy", "\u0412"),
        _Utils_Tuple2("vcy", "\u0432"),
        _Utils_Tuple2("vdash", "\u22A2"),
        _Utils_Tuple2("vDash", "\u22A8"),
        _Utils_Tuple2("Vdash", "\u22A9"),
        _Utils_Tuple2("VDash", "\u22AB"),
        _Utils_Tuple2("Vdashl", "\u2AE6"),
        _Utils_Tuple2("veebar", "\u22BB"),
        _Utils_Tuple2("vee", "\u2228"),
        _Utils_Tuple2("Vee", "\u22C1"),
        _Utils_Tuple2("veeeq", "\u225A"),
        _Utils_Tuple2("vellip", "\u22EE"),
        _Utils_Tuple2("verbar", "|"),
        _Utils_Tuple2("Verbar", "\u2016"),
        _Utils_Tuple2("vert", "|"),
        _Utils_Tuple2("Vert", "\u2016"),
        _Utils_Tuple2("VerticalBar", "\u2223"),
        _Utils_Tuple2("VerticalLine", "|"),
        _Utils_Tuple2("VerticalSeparator", "\u2758"),
        _Utils_Tuple2("VerticalTilde", "\u2240"),
        _Utils_Tuple2("VeryThinSpace", "\u200A"),
        _Utils_Tuple2("Vfr", "\u{1D519}"),
        _Utils_Tuple2("vfr", "\u{1D533}"),
        _Utils_Tuple2("vltri", "\u22B2"),
        _Utils_Tuple2("vnsub", "\u2282\u20D2"),
        _Utils_Tuple2("vnsup", "\u2283\u20D2"),
        _Utils_Tuple2("Vopf", "\u{1D54D}"),
        _Utils_Tuple2("vopf", "\u{1D567}"),
        _Utils_Tuple2("vprop", "\u221D"),
        _Utils_Tuple2("vrtri", "\u22B3"),
        _Utils_Tuple2("Vscr", "\u{1D4B1}"),
        _Utils_Tuple2("vscr", "\u{1D4CB}"),
        _Utils_Tuple2("vsubnE", "\u2ACB\uFE00"),
        _Utils_Tuple2("vsubne", "\u228A\uFE00"),
        _Utils_Tuple2("vsupnE", "\u2ACC\uFE00"),
        _Utils_Tuple2("vsupne", "\u228B\uFE00"),
        _Utils_Tuple2("Vvdash", "\u22AA"),
        _Utils_Tuple2("vzigzag", "\u299A"),
        _Utils_Tuple2("Wcirc", "\u0174"),
        _Utils_Tuple2("wcirc", "\u0175"),
        _Utils_Tuple2("wedbar", "\u2A5F"),
        _Utils_Tuple2("wedge", "\u2227"),
        _Utils_Tuple2("Wedge", "\u22C0"),
        _Utils_Tuple2("wedgeq", "\u2259"),
        _Utils_Tuple2("weierp", "\u2118"),
        _Utils_Tuple2("Wfr", "\u{1D51A}"),
        _Utils_Tuple2("wfr", "\u{1D534}"),
        _Utils_Tuple2("Wopf", "\u{1D54E}"),
        _Utils_Tuple2("wopf", "\u{1D568}"),
        _Utils_Tuple2("wp", "\u2118"),
        _Utils_Tuple2("wr", "\u2240"),
        _Utils_Tuple2("wreath", "\u2240"),
        _Utils_Tuple2("Wscr", "\u{1D4B2}"),
        _Utils_Tuple2("wscr", "\u{1D4CC}"),
        _Utils_Tuple2("xcap", "\u22C2"),
        _Utils_Tuple2("xcirc", "\u25EF"),
        _Utils_Tuple2("xcup", "\u22C3"),
        _Utils_Tuple2("xdtri", "\u25BD"),
        _Utils_Tuple2("Xfr", "\u{1D51B}"),
        _Utils_Tuple2("xfr", "\u{1D535}"),
        _Utils_Tuple2("xharr", "\u27F7"),
        _Utils_Tuple2("xhArr", "\u27FA"),
        _Utils_Tuple2("Xi", "\u039E"),
        _Utils_Tuple2("xi", "\u03BE"),
        _Utils_Tuple2("xlarr", "\u27F5"),
        _Utils_Tuple2("xlArr", "\u27F8"),
        _Utils_Tuple2("xmap", "\u27FC"),
        _Utils_Tuple2("xnis", "\u22FB"),
        _Utils_Tuple2("xodot", "\u2A00"),
        _Utils_Tuple2("Xopf", "\u{1D54F}"),
        _Utils_Tuple2("xopf", "\u{1D569}"),
        _Utils_Tuple2("xoplus", "\u2A01"),
        _Utils_Tuple2("xotime", "\u2A02"),
        _Utils_Tuple2("xrarr", "\u27F6"),
        _Utils_Tuple2("xrArr", "\u27F9"),
        _Utils_Tuple2("Xscr", "\u{1D4B3}"),
        _Utils_Tuple2("xscr", "\u{1D4CD}"),
        _Utils_Tuple2("xsqcup", "\u2A06"),
        _Utils_Tuple2("xuplus", "\u2A04"),
        _Utils_Tuple2("xutri", "\u25B3"),
        _Utils_Tuple2("xvee", "\u22C1"),
        _Utils_Tuple2("xwedge", "\u22C0"),
        _Utils_Tuple2("Yacute", "\xDD"),
        _Utils_Tuple2("yacute", "\xFD"),
        _Utils_Tuple2("YAcy", "\u042F"),
        _Utils_Tuple2("yacy", "\u044F"),
        _Utils_Tuple2("Ycirc", "\u0176"),
        _Utils_Tuple2("ycirc", "\u0177"),
        _Utils_Tuple2("Ycy", "\u042B"),
        _Utils_Tuple2("ycy", "\u044B"),
        _Utils_Tuple2("yen", "\xA5"),
        _Utils_Tuple2("Yfr", "\u{1D51C}"),
        _Utils_Tuple2("yfr", "\u{1D536}"),
        _Utils_Tuple2("YIcy", "\u0407"),
        _Utils_Tuple2("yicy", "\u0457"),
        _Utils_Tuple2("Yopf", "\u{1D550}"),
        _Utils_Tuple2("yopf", "\u{1D56A}"),
        _Utils_Tuple2("Yscr", "\u{1D4B4}"),
        _Utils_Tuple2("yscr", "\u{1D4CE}"),
        _Utils_Tuple2("YUcy", "\u042E"),
        _Utils_Tuple2("yucy", "\u044E"),
        _Utils_Tuple2("yuml", "\xFF"),
        _Utils_Tuple2("Yuml", "\u0178"),
        _Utils_Tuple2("Zacute", "\u0179"),
        _Utils_Tuple2("zacute", "\u017A"),
        _Utils_Tuple2("Zcaron", "\u017D"),
        _Utils_Tuple2("zcaron", "\u017E"),
        _Utils_Tuple2("Zcy", "\u0417"),
        _Utils_Tuple2("zcy", "\u0437"),
        _Utils_Tuple2("Zdot", "\u017B"),
        _Utils_Tuple2("zdot", "\u017C"),
        _Utils_Tuple2("zeetrf", "\u2128"),
        _Utils_Tuple2("ZeroWidthSpace", "\u200B"),
        _Utils_Tuple2("Zeta", "\u0396"),
        _Utils_Tuple2("zeta", "\u03B6"),
        _Utils_Tuple2("zfr", "\u{1D537}"),
        _Utils_Tuple2("Zfr", "\u2128"),
        _Utils_Tuple2("ZHcy", "\u0416"),
        _Utils_Tuple2("zhcy", "\u0436"),
        _Utils_Tuple2("zigrarr", "\u21DD"),
        _Utils_Tuple2("zopf", "\u{1D56B}"),
        _Utils_Tuple2("Zopf", "\u2124"),
        _Utils_Tuple2("Zscr", "\u{1D4B5}"),
        _Utils_Tuple2("zscr", "\u{1D4CF}"),
        _Utils_Tuple2("zwj", "\u200D"),
        _Utils_Tuple2("zwnj", "\u200C")
      ]
    )
  );
  var $hecrj$html_parser$Html$Parser$namedCharacterReference = A2(
    $elm$parser$Parser$map,
    function(reference) {
      return A2(
        $elm$core$Maybe$withDefault,
        "&" + (reference + ";"),
        A2($elm$core$Dict$get, reference, $hecrj$html_parser$Html$Parser$NamedCharacterReferences$dict)
      );
    },
    $elm$parser$Parser$getChompedString(
      $hecrj$html_parser$Html$Parser$chompOneOrMore($elm$core$Char$isAlpha)
    )
  );
  var $elm$core$String$fromChar = function(_char) {
    return A2($elm$core$String$cons, _char, "");
  };
  var $elm$core$Char$fromCode = _Char_fromCode;
  var $elm$core$Basics$pow = _Basics_pow;
  var $rtfeldman$elm_hex$Hex$fromStringHelp = F3(
    function(position, chars, accumulated) {
      fromStringHelp:
        while (true) {
          if (!chars.b) {
            return $elm$core$Result$Ok(accumulated);
          } else {
            var _char = chars.a;
            var rest = chars.b;
            switch (_char) {
              case "0":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated;
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "1":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "2":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 2 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "3":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 3 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "4":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 4 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "5":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 5 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "6":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 6 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "7":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 7 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "8":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 8 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "9":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 9 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "a":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 10 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "b":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 11 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "c":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 12 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "d":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 13 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "e":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 14 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              case "f":
                var $temp$position = position - 1, $temp$chars = rest, $temp$accumulated = accumulated + 15 * A2($elm$core$Basics$pow, 16, position);
                position = $temp$position;
                chars = $temp$chars;
                accumulated = $temp$accumulated;
                continue fromStringHelp;
              default:
                var nonHex = _char;
                return $elm$core$Result$Err(
                  $elm$core$String$fromChar(nonHex) + " is not a valid hexadecimal character."
                );
            }
          }
        }
    }
  );
  var $elm$core$Result$map = F2(
    function(func, ra) {
      if (!ra.$) {
        var a = ra.a;
        return $elm$core$Result$Ok(
          func(a)
        );
      } else {
        var e = ra.a;
        return $elm$core$Result$Err(e);
      }
    }
  );
  var $elm$core$String$foldr = _String_foldr;
  var $elm$core$String$toList = function(string) {
    return A3($elm$core$String$foldr, $elm$core$List$cons, _List_Nil, string);
  };
  var $rtfeldman$elm_hex$Hex$fromString = function(str) {
    if ($elm$core$String$isEmpty(str)) {
      return $elm$core$Result$Err("Empty strings are not valid hexadecimal strings.");
    } else {
      var result = (function() {
        if (A2($elm$core$String$startsWith, "-", str)) {
          var list = A2(
            $elm$core$Maybe$withDefault,
            _List_Nil,
            $elm$core$List$tail(
              $elm$core$String$toList(str)
            )
          );
          return A2(
            $elm$core$Result$map,
            $elm$core$Basics$negate,
            A3(
              $rtfeldman$elm_hex$Hex$fromStringHelp,
              $elm$core$List$length(list) - 1,
              list,
              0
            )
          );
        } else {
          return A3(
            $rtfeldman$elm_hex$Hex$fromStringHelp,
            $elm$core$String$length(str) - 1,
            $elm$core$String$toList(str),
            0
          );
        }
      })();
      var formatError = function(err) {
        return A2(
          $elm$core$String$join,
          " ",
          _List_fromArray(
            ['"' + (str + '"'), "is not a valid hexadecimal string because", err]
          )
        );
      };
      return A2($elm$core$Result$mapError, formatError, result);
    }
  };
  var $elm$core$Char$isHexDigit = function(_char) {
    var code = $elm$core$Char$toCode(_char);
    return 48 <= code && code <= 57 || (65 <= code && code <= 70 || 97 <= code && code <= 102);
  };
  var $hecrj$html_parser$Html$Parser$hexadecimal = A2(
    $elm$parser$Parser$andThen,
    function(hex) {
      var _v0 = $rtfeldman$elm_hex$Hex$fromString(
        $elm$core$String$toLower(hex)
      );
      if (!_v0.$) {
        var value = _v0.a;
        return $elm$parser$Parser$succeed(value);
      } else {
        var error = _v0.a;
        return $elm$parser$Parser$problem(error);
      }
    },
    $elm$parser$Parser$getChompedString(
      $hecrj$html_parser$Html$Parser$chompOneOrMore($elm$core$Char$isHexDigit)
    )
  );
  var $elm$parser$Parser$ExpectingInt = { $: 1 };
  var $elm$parser$Parser$Advanced$consumeBase = _Parser_consumeBase;
  var $elm$parser$Parser$Advanced$consumeBase16 = _Parser_consumeBase16;
  var $elm$parser$Parser$Advanced$bumpOffset = F2(
    function(newOffset, s) {
      return { fL: s.fL + (newOffset - s.c), j: s.j, k: s.k, c: newOffset, gL: s.gL, b: s.b };
    }
  );
  var $elm$parser$Parser$Advanced$chompBase10 = _Parser_chompBase10;
  var $elm$parser$Parser$Advanced$isAsciiCode = _Parser_isAsciiCode;
  var $elm$parser$Parser$Advanced$consumeExp = F2(
    function(offset, src) {
      if (A3($elm$parser$Parser$Advanced$isAsciiCode, 101, offset, src) || A3($elm$parser$Parser$Advanced$isAsciiCode, 69, offset, src)) {
        var eOffset = offset + 1;
        var expOffset = A3($elm$parser$Parser$Advanced$isAsciiCode, 43, eOffset, src) || A3($elm$parser$Parser$Advanced$isAsciiCode, 45, eOffset, src) ? eOffset + 1 : eOffset;
        var newOffset = A2($elm$parser$Parser$Advanced$chompBase10, expOffset, src);
        return _Utils_eq(expOffset, newOffset) ? -newOffset : newOffset;
      } else {
        return offset;
      }
    }
  );
  var $elm$parser$Parser$Advanced$consumeDotAndExp = F2(
    function(offset, src) {
      return A3($elm$parser$Parser$Advanced$isAsciiCode, 46, offset, src) ? A2(
        $elm$parser$Parser$Advanced$consumeExp,
        A2($elm$parser$Parser$Advanced$chompBase10, offset + 1, src),
        src
      ) : A2($elm$parser$Parser$Advanced$consumeExp, offset, src);
    }
  );
  var $elm$parser$Parser$Advanced$finalizeInt = F5(
    function(invalid, handler, startOffset, _v0, s) {
      var endOffset = _v0.a;
      var n = _v0.b;
      if (handler.$ === 1) {
        var x = handler.a;
        return A2(
          $elm$parser$Parser$Advanced$Bad,
          true,
          A2($elm$parser$Parser$Advanced$fromState, s, x)
        );
      } else {
        var toValue = handler.a;
        return _Utils_eq(startOffset, endOffset) ? A2(
          $elm$parser$Parser$Advanced$Bad,
          _Utils_cmp(s.c, startOffset) < 0,
          A2($elm$parser$Parser$Advanced$fromState, s, invalid)
        ) : A3(
          $elm$parser$Parser$Advanced$Good,
          true,
          toValue(n),
          A2($elm$parser$Parser$Advanced$bumpOffset, endOffset, s)
        );
      }
    }
  );
  var $elm$parser$Parser$Advanced$finalizeFloat = F6(
    function(invalid, expecting, intSettings, floatSettings, intPair, s) {
      var intOffset = intPair.a;
      var floatOffset = A2($elm$parser$Parser$Advanced$consumeDotAndExp, intOffset, s.b);
      if (floatOffset < 0) {
        return A2(
          $elm$parser$Parser$Advanced$Bad,
          true,
          A4($elm$parser$Parser$Advanced$fromInfo, s.gL, s.fL - (floatOffset + s.c), invalid, s.j)
        );
      } else {
        if (_Utils_eq(s.c, floatOffset)) {
          return A2(
            $elm$parser$Parser$Advanced$Bad,
            false,
            A2($elm$parser$Parser$Advanced$fromState, s, expecting)
          );
        } else {
          if (_Utils_eq(intOffset, floatOffset)) {
            return A5($elm$parser$Parser$Advanced$finalizeInt, invalid, intSettings, s.c, intPair, s);
          } else {
            if (floatSettings.$ === 1) {
              var x = floatSettings.a;
              return A2(
                $elm$parser$Parser$Advanced$Bad,
                true,
                A2($elm$parser$Parser$Advanced$fromState, s, invalid)
              );
            } else {
              var toValue = floatSettings.a;
              var _v1 = $elm$core$String$toFloat(
                A3($elm$core$String$slice, s.c, floatOffset, s.b)
              );
              if (_v1.$ === 1) {
                return A2(
                  $elm$parser$Parser$Advanced$Bad,
                  true,
                  A2($elm$parser$Parser$Advanced$fromState, s, invalid)
                );
              } else {
                var n = _v1.a;
                return A3(
                  $elm$parser$Parser$Advanced$Good,
                  true,
                  toValue(n),
                  A2($elm$parser$Parser$Advanced$bumpOffset, floatOffset, s)
                );
              }
            }
          }
        }
      }
    }
  );
  var $elm$parser$Parser$Advanced$number = function(c) {
    return function(s) {
      if (A3($elm$parser$Parser$Advanced$isAsciiCode, 48, s.c, s.b)) {
        var zeroOffset = s.c + 1;
        var baseOffset = zeroOffset + 1;
        return A3($elm$parser$Parser$Advanced$isAsciiCode, 120, zeroOffset, s.b) ? A5(
          $elm$parser$Parser$Advanced$finalizeInt,
          c.f6,
          c.et,
          baseOffset,
          A2($elm$parser$Parser$Advanced$consumeBase16, baseOffset, s.b),
          s
        ) : A3($elm$parser$Parser$Advanced$isAsciiCode, 111, zeroOffset, s.b) ? A5(
          $elm$parser$Parser$Advanced$finalizeInt,
          c.f6,
          c.eR,
          baseOffset,
          A3($elm$parser$Parser$Advanced$consumeBase, 8, baseOffset, s.b),
          s
        ) : A3($elm$parser$Parser$Advanced$isAsciiCode, 98, zeroOffset, s.b) ? A5(
          $elm$parser$Parser$Advanced$finalizeInt,
          c.f6,
          c.d_,
          baseOffset,
          A3($elm$parser$Parser$Advanced$consumeBase, 2, baseOffset, s.b),
          s
        ) : A6(
          $elm$parser$Parser$Advanced$finalizeFloat,
          c.f6,
          c.ei,
          c.eB,
          c.em,
          _Utils_Tuple2(zeroOffset, 0),
          s
        );
      } else {
        return A6(
          $elm$parser$Parser$Advanced$finalizeFloat,
          c.f6,
          c.ei,
          c.eB,
          c.em,
          A3($elm$parser$Parser$Advanced$consumeBase, 10, s.c, s.b),
          s
        );
      }
    };
  };
  var $elm$parser$Parser$Advanced$int = F2(
    function(expecting, invalid) {
      return $elm$parser$Parser$Advanced$number(
        {
          d_: $elm$core$Result$Err(invalid),
          ei: expecting,
          em: $elm$core$Result$Err(invalid),
          et: $elm$core$Result$Err(invalid),
          eB: $elm$core$Result$Ok($elm$core$Basics$identity),
          f6: invalid,
          eR: $elm$core$Result$Err(invalid)
        }
      );
    }
  );
  var $elm$parser$Parser$int = A2($elm$parser$Parser$Advanced$int, $elm$parser$Parser$ExpectingInt, $elm$parser$Parser$ExpectingInt);
  var $hecrj$html_parser$Html$Parser$numericCharacterReference = (function() {
    var codepoint = $elm$parser$Parser$oneOf(
      _List_fromArray(
        [
          A2(
            $elm$parser$Parser$keeper,
            A2(
              $elm$parser$Parser$ignorer,
              $elm$parser$Parser$succeed($elm$core$Basics$identity),
              $elm$parser$Parser$chompIf(
                function(c) {
                  return c === "x" || c === "X";
                }
              )
            ),
            $hecrj$html_parser$Html$Parser$hexadecimal
          ),
          A2(
            $elm$parser$Parser$keeper,
            A2(
              $elm$parser$Parser$ignorer,
              $elm$parser$Parser$succeed($elm$core$Basics$identity),
              $elm$parser$Parser$chompWhile(
                $elm$core$Basics$eq("0")
              )
            ),
            $elm$parser$Parser$int
          )
        ]
      )
    );
    return A2(
      $elm$parser$Parser$keeper,
      A2(
        $elm$parser$Parser$ignorer,
        $elm$parser$Parser$succeed($elm$core$Basics$identity),
        $elm$parser$Parser$chompIf(
          $elm$core$Basics$eq("#")
        )
      ),
      A2(
        $elm$parser$Parser$map,
        A2($elm$core$Basics$composeR, $elm$core$Char$fromCode, $elm$core$String$fromChar),
        codepoint
      )
    );
  })();
  var $hecrj$html_parser$Html$Parser$characterReference = A2(
    $elm$parser$Parser$keeper,
    A2(
      $elm$parser$Parser$ignorer,
      $elm$parser$Parser$succeed($elm$core$Basics$identity),
      $elm$parser$Parser$chompIf(
        $elm$core$Basics$eq("&")
      )
    ),
    $elm$parser$Parser$oneOf(
      _List_fromArray(
        [
          A2(
            $elm$parser$Parser$ignorer,
            $elm$parser$Parser$backtrackable($hecrj$html_parser$Html$Parser$namedCharacterReference),
            $hecrj$html_parser$Html$Parser$chompSemicolon
          ),
          A2(
            $elm$parser$Parser$ignorer,
            $elm$parser$Parser$backtrackable($hecrj$html_parser$Html$Parser$numericCharacterReference),
            $hecrj$html_parser$Html$Parser$chompSemicolon
          ),
          $elm$parser$Parser$succeed("&")
        ]
      )
    )
  );
  var $hecrj$html_parser$Html$Parser$tagAttributeQuotedValue = function(quote) {
    var isQuotedValueChar = function(c) {
      return !_Utils_eq(c, quote) && c !== "&";
    };
    return A2(
      $elm$parser$Parser$keeper,
      A2(
        $elm$parser$Parser$ignorer,
        $elm$parser$Parser$succeed($elm$core$Basics$identity),
        $elm$parser$Parser$chompIf(
          $elm$core$Basics$eq(quote)
        )
      ),
      A2(
        $elm$parser$Parser$ignorer,
        A2(
          $elm$parser$Parser$map,
          $elm$core$String$join(""),
          $hecrj$html_parser$Html$Parser$many(
            $elm$parser$Parser$oneOf(
              _List_fromArray(
                [
                  $elm$parser$Parser$getChompedString(
                    $hecrj$html_parser$Html$Parser$chompOneOrMore(isQuotedValueChar)
                  ),
                  $hecrj$html_parser$Html$Parser$characterReference
                ]
              )
            )
          )
        ),
        $elm$parser$Parser$chompIf(
          $elm$core$Basics$eq(quote)
        )
      )
    );
  };
  var $hecrj$html_parser$Html$Parser$oneOrMore = F2(
    function(type_, parser_) {
      return A2(
        $elm$parser$Parser$loop,
        _List_Nil,
        function(list) {
          return $elm$parser$Parser$oneOf(
            _List_fromArray(
              [
                A2(
                  $elm$parser$Parser$map,
                  function(_new) {
                    return $elm$parser$Parser$Loop(
                      A2($elm$core$List$cons, _new, list)
                    );
                  },
                  parser_
                ),
                $elm$core$List$isEmpty(list) ? $elm$parser$Parser$problem("expecting at least one " + type_) : $elm$parser$Parser$succeed(
                  $elm$parser$Parser$Done(
                    $elm$core$List$reverse(list)
                  )
                )
              ]
            )
          );
        }
      );
    }
  );
  var $hecrj$html_parser$Html$Parser$tagAttributeUnquotedValue = (function() {
    var isUnquotedValueChar = function(c) {
      return !$hecrj$html_parser$Html$Parser$isSpaceCharacter(c) && (c !== '"' && (c !== "'" && (c !== "=" && (c !== "<" && (c !== ">" && (c !== "`" && c !== "&"))))));
    };
    return A2(
      $elm$parser$Parser$map,
      $elm$core$String$join(""),
      A2(
        $hecrj$html_parser$Html$Parser$oneOrMore,
        "attribute value",
        $elm$parser$Parser$oneOf(
          _List_fromArray(
            [
              $elm$parser$Parser$getChompedString(
                $hecrj$html_parser$Html$Parser$chompOneOrMore(isUnquotedValueChar)
              ),
              $hecrj$html_parser$Html$Parser$characterReference
            ]
          )
        )
      )
    );
  })();
  var $hecrj$html_parser$Html$Parser$tagAttributeValue = $elm$parser$Parser$oneOf(
    _List_fromArray(
      [
        A2(
          $elm$parser$Parser$keeper,
          A2(
            $elm$parser$Parser$ignorer,
            A2(
              $elm$parser$Parser$ignorer,
              $elm$parser$Parser$succeed($elm$core$Basics$identity),
              $elm$parser$Parser$chompIf(
                $elm$core$Basics$eq("=")
              )
            ),
            $elm$parser$Parser$chompWhile($hecrj$html_parser$Html$Parser$isSpaceCharacter)
          ),
          $elm$parser$Parser$oneOf(
            _List_fromArray(
              [
                $hecrj$html_parser$Html$Parser$tagAttributeUnquotedValue,
                $hecrj$html_parser$Html$Parser$tagAttributeQuotedValue('"'),
                $hecrj$html_parser$Html$Parser$tagAttributeQuotedValue("'")
              ]
            )
          )
        ),
        $elm$parser$Parser$succeed("")
      ]
    )
  );
  var $hecrj$html_parser$Html$Parser$tagAttribute = A2(
    $elm$parser$Parser$keeper,
    A2(
      $elm$parser$Parser$keeper,
      $elm$parser$Parser$succeed($elm$core$Tuple$pair),
      A2(
        $elm$parser$Parser$ignorer,
        $hecrj$html_parser$Html$Parser$tagAttributeName,
        $elm$parser$Parser$chompWhile($hecrj$html_parser$Html$Parser$isSpaceCharacter)
      )
    ),
    A2(
      $elm$parser$Parser$ignorer,
      $hecrj$html_parser$Html$Parser$tagAttributeValue,
      $elm$parser$Parser$chompWhile($hecrj$html_parser$Html$Parser$isSpaceCharacter)
    )
  );
  var $hecrj$html_parser$Html$Parser$tagAttributes = $hecrj$html_parser$Html$Parser$many($hecrj$html_parser$Html$Parser$tagAttribute);
  var $hecrj$html_parser$Html$Parser$tagName = A2(
    $elm$parser$Parser$map,
    $elm$core$String$toLower,
    $elm$parser$Parser$getChompedString(
      A2(
        $elm$parser$Parser$ignorer,
        $elm$parser$Parser$chompIf($elm$core$Char$isAlphaNum),
        $elm$parser$Parser$chompWhile(
          function(c) {
            return $elm$core$Char$isAlphaNum(c) || c === "-";
          }
        )
      )
    )
  );
  var $hecrj$html_parser$Html$Parser$Text = function(a) {
    return { $: 0, a };
  };
  var $hecrj$html_parser$Html$Parser$text = A2(
    $elm$parser$Parser$map,
    A2(
      $elm$core$Basics$composeR,
      $elm$core$String$join(""),
      $hecrj$html_parser$Html$Parser$Text
    ),
    A2(
      $hecrj$html_parser$Html$Parser$oneOrMore,
      "text element",
      $elm$parser$Parser$oneOf(
        _List_fromArray(
          [
            $elm$parser$Parser$getChompedString(
              $hecrj$html_parser$Html$Parser$chompOneOrMore(
                function(c) {
                  return c !== "<" && c !== "&";
                }
              )
            ),
            $hecrj$html_parser$Html$Parser$characterReference
          ]
        )
      )
    )
  );
  function $hecrj$html_parser$Html$Parser$cyclic$node() {
    return $elm$parser$Parser$oneOf(
      _List_fromArray(
        [
          $hecrj$html_parser$Html$Parser$text,
          $hecrj$html_parser$Html$Parser$comment,
          $hecrj$html_parser$Html$Parser$cyclic$element()
        ]
      )
    );
  }
  function $hecrj$html_parser$Html$Parser$cyclic$element() {
    return A2(
      $elm$parser$Parser$andThen,
      function(_v0) {
        var name = _v0.a;
        var attributes = _v0.b;
        return $hecrj$html_parser$Html$Parser$isVoidElement(name) ? A2(
          $elm$parser$Parser$ignorer,
          A2(
            $elm$parser$Parser$ignorer,
            $elm$parser$Parser$succeed(
              A3($hecrj$html_parser$Html$Parser$Element, name, attributes, _List_Nil)
            ),
            $elm$parser$Parser$oneOf(
              _List_fromArray(
                [
                  $elm$parser$Parser$chompIf(
                    $elm$core$Basics$eq("/")
                  ),
                  $elm$parser$Parser$succeed(0)
                ]
              )
            )
          ),
          $elm$parser$Parser$chompIf(
            $elm$core$Basics$eq(">")
          )
        ) : A2(
          $elm$parser$Parser$keeper,
          A2(
            $elm$parser$Parser$ignorer,
            $elm$parser$Parser$succeed(
              A2($hecrj$html_parser$Html$Parser$Element, name, attributes)
            ),
            $elm$parser$Parser$chompIf(
              $elm$core$Basics$eq(">")
            )
          ),
          A2(
            $elm$parser$Parser$ignorer,
            $hecrj$html_parser$Html$Parser$many(
              $elm$parser$Parser$backtrackable(
                $hecrj$html_parser$Html$Parser$cyclic$node()
              )
            ),
            $hecrj$html_parser$Html$Parser$closingTag(name)
          )
        );
      },
      A2(
        $elm$parser$Parser$keeper,
        A2(
          $elm$parser$Parser$keeper,
          A2(
            $elm$parser$Parser$ignorer,
            $elm$parser$Parser$succeed($elm$core$Tuple$pair),
            $elm$parser$Parser$chompIf(
              $elm$core$Basics$eq("<")
            )
          ),
          A2(
            $elm$parser$Parser$ignorer,
            $hecrj$html_parser$Html$Parser$tagName,
            $elm$parser$Parser$chompWhile($hecrj$html_parser$Html$Parser$isSpaceCharacter)
          )
        ),
        $hecrj$html_parser$Html$Parser$tagAttributes
      )
    );
  }
  var $hecrj$html_parser$Html$Parser$node = $hecrj$html_parser$Html$Parser$cyclic$node();
  $hecrj$html_parser$Html$Parser$cyclic$node = function() {
    return $hecrj$html_parser$Html$Parser$node;
  };
  var $hecrj$html_parser$Html$Parser$element = $hecrj$html_parser$Html$Parser$cyclic$element();
  $hecrj$html_parser$Html$Parser$cyclic$element = function() {
    return $hecrj$html_parser$Html$Parser$element;
  };
  var $elm$parser$Parser$DeadEnd = F3(
    function(row, col, problem) {
      return { fL: col, dD: problem, gL: row };
    }
  );
  var $elm$parser$Parser$problemToDeadEnd = function(p) {
    return A3($elm$parser$Parser$DeadEnd, p.gL, p.fL, p.dD);
  };
  var $elm$parser$Parser$Advanced$bagToList = F2(
    function(bag, list) {
      bagToList:
        while (true) {
          switch (bag.$) {
            case 0:
              return list;
            case 1:
              var bag1 = bag.a;
              var x = bag.b;
              var $temp$bag = bag1, $temp$list = A2($elm$core$List$cons, x, list);
              bag = $temp$bag;
              list = $temp$list;
              continue bagToList;
            default:
              var bag1 = bag.a;
              var bag2 = bag.b;
              var $temp$bag = bag1, $temp$list = A2($elm$parser$Parser$Advanced$bagToList, bag2, list);
              bag = $temp$bag;
              list = $temp$list;
              continue bagToList;
          }
        }
    }
  );
  var $elm$parser$Parser$Advanced$run = F2(
    function(_v0, src) {
      var parse = _v0;
      var _v1 = parse(
        { fL: 1, j: _List_Nil, k: 1, c: 0, gL: 1, b: src }
      );
      if (!_v1.$) {
        var value = _v1.b;
        return $elm$core$Result$Ok(value);
      } else {
        var bag = _v1.b;
        return $elm$core$Result$Err(
          A2($elm$parser$Parser$Advanced$bagToList, bag, _List_Nil)
        );
      }
    }
  );
  var $elm$parser$Parser$run = F2(
    function(parser, source) {
      var _v0 = A2($elm$parser$Parser$Advanced$run, parser, source);
      if (!_v0.$) {
        var a = _v0.a;
        return $elm$core$Result$Ok(a);
      } else {
        var problems = _v0.a;
        return $elm$core$Result$Err(
          A2($elm$core$List$map, $elm$parser$Parser$problemToDeadEnd, problems)
        );
      }
    }
  );
  var $hecrj$html_parser$Html$Parser$run = function(str) {
    return $elm$core$String$isEmpty(str) ? $elm$core$Result$Ok(_List_Nil) : A2(
      $elm$parser$Parser$run,
      A2($hecrj$html_parser$Html$Parser$oneOrMore, "node", $hecrj$html_parser$Html$Parser$node),
      str
    );
  };
  var $author$project$View$HtmlRenderer$isAllowedTag = function(tag) {
    return A2(
      $elm$core$List$member,
      tag,
      _List_fromArray(
        ["p", "br", "em", "i", "strong", "b", "a", "ul", "ol", "li", "span", "img"]
      )
    );
  };
  var $author$project$View$HtmlRenderer$ensureAnchorDefaults = function(attrs) {
    var hasTarget = A2(
      $elm$core$List$any,
      function(attr) {
        return attr.a === "target";
      },
      attrs
    );
    var hasRel = A2(
      $elm$core$List$any,
      function(attr) {
        return attr.a === "rel";
      },
      attrs
    );
    return (function(current) {
      return hasRel ? current : A2(
        $elm$core$List$cons,
        _Utils_Tuple2("rel", "noopener noreferrer"),
        current
      );
    })(
      (function(current) {
        return hasTarget ? current : A2(
          $elm$core$List$cons,
          _Utils_Tuple2("target", "_blank"),
          current
        );
      })(attrs)
    );
  };
  var $author$project$View$HtmlRenderer$sanitizeAnchorAttr = function(attr) {
    var _v0 = attr.a;
    if (_v0 === "href") {
      return $elm$core$Maybe$Just(attr);
    } else {
      return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$View$HtmlRenderer$sanitizeImageAttr = function(attr) {
    var _v0 = attr.a;
    switch (_v0) {
      case "alt":
        return $elm$core$Maybe$Just(attr);
      case "src":
        return $elm$core$Maybe$Just(attr);
      default:
        return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$View$HtmlRenderer$sanitizeAttrs = F2(
    function(tag, attrs) {
      switch (tag) {
        case "a":
          return $author$project$View$HtmlRenderer$ensureAnchorDefaults(
            A2($elm$core$List$filterMap, $author$project$View$HtmlRenderer$sanitizeAnchorAttr, attrs)
          );
        case "img":
          return A2($elm$core$List$filterMap, $author$project$View$HtmlRenderer$sanitizeImageAttr, attrs);
        default:
          return _List_Nil;
      }
    }
  );
  var $author$project$View$HtmlRenderer$sanitizeNode = function(node) {
    switch (node.$) {
      case 0:
        var textValue = node.a;
        return _List_fromArray(
          [
            $hecrj$html_parser$Html$Parser$Text(textValue)
          ]
        );
      case 1:
        var tag = node.a;
        var attrs = node.b;
        var children = node.c;
        return $author$project$View$HtmlRenderer$isAllowedTag(tag) ? _List_fromArray(
          [
            A3(
              $hecrj$html_parser$Html$Parser$Element,
              tag,
              A2($author$project$View$HtmlRenderer$sanitizeAttrs, tag, attrs),
              $author$project$View$HtmlRenderer$sanitizeNodes(children)
            )
          ]
        ) : $author$project$View$HtmlRenderer$sanitizeNodes(children);
      default:
        return _List_Nil;
    }
  };
  var $author$project$View$HtmlRenderer$sanitizeNodes = function(nodes) {
    return A2($elm$core$List$concatMap, $author$project$View$HtmlRenderer$sanitizeNode, nodes);
  };
  var $elm$html$Html$node = $elm$virtual_dom$VirtualDom$node;
  var $elm$html$Html$text = $elm$virtual_dom$VirtualDom$text;
  var $elm$html$Html$Attributes$attribute = $elm$virtual_dom$VirtualDom$attribute;
  var $hecrj$html_parser$Html$Parser$Util$toAttribute = function(_v0) {
    var name = _v0.a;
    var value = _v0.b;
    return A2($elm$html$Html$Attributes$attribute, name, value);
  };
  var $hecrj$html_parser$Html$Parser$Util$toVirtualDom = function(nodes) {
    return A2($elm$core$List$map, $hecrj$html_parser$Html$Parser$Util$toVirtualDomEach, nodes);
  };
  var $hecrj$html_parser$Html$Parser$Util$toVirtualDomEach = function(node) {
    switch (node.$) {
      case 1:
        var name = node.a;
        var attrs = node.b;
        var children = node.c;
        return A3(
          $elm$html$Html$node,
          name,
          A2($elm$core$List$map, $hecrj$html_parser$Html$Parser$Util$toAttribute, attrs),
          $hecrj$html_parser$Html$Parser$Util$toVirtualDom(children)
        );
      case 0:
        var s = node.a;
        return $elm$html$Html$text(s);
      default:
        return $elm$html$Html$text("");
    }
  };
  var $author$project$View$HtmlRenderer$unwrapRootDiv = function(nodes) {
    if (nodes.b && nodes.a.$ === 1 && nodes.a.a === "div" && !nodes.b.b) {
      var _v1 = nodes.a;
      var children = _v1.c;
      return children;
    } else {
      return nodes;
    }
  };
  var $author$project$View$HtmlRenderer$renderHtml = function(rawHtml) {
    var renderNodes = function(nodes2) {
      return A2(
        $elm$core$List$map,
        $rtfeldman$elm_css$Html$Styled$fromUnstyled,
        $hecrj$html_parser$Html$Parser$Util$toVirtualDom(
          $author$project$View$HtmlRenderer$sanitizeNodes(nodes2)
        )
      );
    };
    var normalized = $author$project$View$HtmlRenderer$normalizeHtml(rawHtml);
    var _v0 = $hecrj$html_parser$Html$Parser$run(normalized);
    if (!_v0.$) {
      var nodes = _v0.a;
      return renderNodes(nodes);
    } else {
      var _v1 = $hecrj$html_parser$Html$Parser$run("<div>" + (normalized + "</div>"));
      if (!_v1.$) {
        var nodes = _v1.a;
        return renderNodes(
          $author$project$View$HtmlRenderer$unwrapRootDiv(nodes)
        );
      } else {
        return _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text(rawHtml)
          ]
        );
      }
    }
  };
  var $rtfeldman$elm_css$Html$Styled$Attributes$target = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("target");
  var $author$project$View$ManifestInfoModal$viewingDirectionLabel = function(direction) {
    switch (direction) {
      case 0:
        return "Left to Right";
      case 1:
        return "Right to Left";
      case 2:
        return "Top to Bottom";
      default:
        return "Bottom to Top";
    }
  };
  var $author$project$View$ManifestInfoModal$behaviorLabel = function(behavior) {
    switch (behavior) {
      case 0:
        return "Auto-advance";
      case 1:
        return "No auto-advance";
      case 2:
        return "Repeat";
      case 3:
        return "No repeat";
      case 4:
        return "Unordered";
      case 5:
        return "Individuals";
      case 6:
        return "Continuous";
      case 7:
        return "Paged";
      case 8:
        return "Facing pages";
      case 9:
        return "Non-paged";
      case 10:
        return "Multi-part";
      case 11:
        return "Together";
      case 12:
        return "Sequence";
      case 13:
        return "Thumbnail nav";
      case 14:
        return "No nav";
      default:
        return "Hidden";
    }
  };
  var $author$project$View$ManifestInfoModal$viewingHintLabel = function(hint) {
    switch (hint) {
      case 0:
        return "Paged";
      case 1:
        return "Individuals";
      case 2:
        return "Continuous";
      case 3:
        return "Multi-part";
      case 4:
        return "Non-paged";
      case 5:
        return "Top";
      default:
        return "Facing pages";
    }
  };
  var $author$project$View$ManifestInfoModal$viewingLayoutLabel = function(layout) {
    if (!layout.$) {
      var hint = layout.a;
      return "Hint: " + $author$project$View$ManifestInfoModal$viewingHintLabel(hint);
    } else {
      var behaviors = layout.a;
      return $elm$core$List$isEmpty(behaviors) ? "Behavior: None" : "Behavior: " + A2(
        $elm$core$String$join,
        ", ",
        A2($elm$core$List$map, $author$project$View$ManifestInfoModal$behaviorLabel, behaviors)
      );
    }
  };
  var $author$project$View$ManifestInfoModal$buildRows = F2(
    function(model, manifest) {
      var rangeCount = $elm$core$String$fromInt(
        A2(
          $elm$core$Maybe$withDefault,
          0,
          A2(
            $elm$core$Maybe$map,
            $elm$core$List$length,
            $author$project$IIIF$Manifest$toRanges(manifest)
          )
        )
      );
      var manifestUrl = (function() {
        var _v2 = model.O;
        switch (_v2.$) {
          case 2:
            return model.gb;
          case 3:
            var collectionState = _v2.a;
            return A2($elm$core$Maybe$withDefault, model.gb, collectionState.e9);
          default:
            return model.gb;
        }
      })();
      var canvasCount = $elm$core$String$fromInt(
        $elm$core$List$length(
          $author$project$IIIF$Manifest$toCanvases(manifest)
        )
      );
      var _v0 = manifest;
      var version = _v0.a;
      var innerManifest = _v0.b;
      var summaryText = A2(
        $elm$core$Maybe$withDefault,
        "None",
        A2(
          $elm$core$Maybe$map,
          $author$project$IIIF$Language$extractLabelFromLanguageMap(8),
          innerManifest.fj
        )
      );
      var viewingDirection = $author$project$View$ManifestInfoModal$viewingDirectionLabel(innerManifest.fu);
      var viewingHintOrBehavior = $author$project$View$ManifestInfoModal$viewingLayoutLabel(innerManifest.fv);
      var iiifVersion = (function() {
        if (!version) {
          return "IIIF v2";
        } else {
          return "IIIF v3";
        }
      })();
      return A2(
        $elm$core$List$cons,
        _Utils_Tuple2(
          "Manifest URL",
          A2(
            $rtfeldman$elm_css$Html$Styled$a,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$href(manifestUrl),
                $rtfeldman$elm_css$Html$Styled$Attributes$target("_blank"),
                $rtfeldman$elm_css$Html$Styled$Attributes$rel("noopener noreferrer")
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(manifestUrl)
              ]
            )
          )
        ),
        _Utils_ap(
          (function() {
            if ($elm$core$List$isEmpty(model.aG)) {
              return _List_Nil;
            } else {
              var acceptHeaders = A2($elm$core$String$join, ", ", model.aG);
              return _List_fromArray(
                [
                  _Utils_Tuple2(
                    "Accept Headers",
                    $rtfeldman$elm_css$Html$Styled$text(acceptHeaders)
                  )
                ]
              );
            }
          })(),
          _List_fromArray(
            [
              _Utils_Tuple2(
                "IIIF Version",
                $rtfeldman$elm_css$Html$Styled$text(iiifVersion)
              ),
              _Utils_Tuple2(
                "Viewing Hint / Behavior",
                $rtfeldman$elm_css$Html$Styled$text(viewingHintOrBehavior)
              ),
              _Utils_Tuple2(
                "Viewing Direction",
                $rtfeldman$elm_css$Html$Styled$text(viewingDirection)
              ),
              _Utils_Tuple2(
                "Summary",
                summaryText === "None" ? $rtfeldman$elm_css$Html$Styled$text(summaryText) : A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_Nil,
                  $author$project$View$HtmlRenderer$renderHtml(summaryText)
                )
              ),
              _Utils_Tuple2(
                "Canvases",
                $rtfeldman$elm_css$Html$Styled$text(canvasCount)
              ),
              _Utils_Tuple2(
                "Ranges",
                $rtfeldman$elm_css$Html$Styled$text(rangeCount)
              )
            ]
          )
        )
      );
    }
  );
  var $author$project$Styles$manifestInfoLogoWrap = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "gap", "8px"),
      $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$center)
    ]
  );
  var $author$project$Styles$metadataBody = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A2($rtfeldman$elm_css$Css$property, "gap", "10px")
    ]
  );
  var $rtfeldman$elm_css$Css$padding4 = $rtfeldman$elm_css$Css$prop4("padding");
  var $author$project$Styles$modalBody = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "display", "grid"),
      A2($rtfeldman$elm_css$Css$property, "grid-template-columns", "minmax(0, 1fr) 240px"),
      A2($rtfeldman$elm_css$Css$property, "gap", "16px"),
      A4(
        $rtfeldman$elm_css$Css$padding4,
        $rtfeldman$elm_css$Css$px(16),
        $rtfeldman$elm_css$Css$px(20),
        $rtfeldman$elm_css$Css$px(20),
        $rtfeldman$elm_css$Css$px(20)
      ),
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$minHeight(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $author$project$Styles$modalBodyTwoColumn = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "grid-template-columns", "minmax(0, 1fr) 200px"),
      A2($rtfeldman$elm_css$Css$property, "align-items", "start")
    ]
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$alt = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("alt");
  var $rtfeldman$elm_css$Html$Styled$img = $rtfeldman$elm_css$Html$Styled$node("img");
  var $author$project$Styles$manifestInfoLogo = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$height($rtfeldman$elm_css$Css$auto),
      A2($rtfeldman$elm_css$Css$property, "max-width", "180px")
    ]
  );
  var $author$project$View$ManifestInfoModal$providerHomepage = function(provider) {
    return A2($elm$core$Maybe$andThen, $elm$core$List$head, provider.cd);
  };
  var $author$project$View$ManifestInfoModal$providerLogo = function(provider) {
    return A2($elm$core$Maybe$andThen, $elm$core$List$head, provider.ci);
  };
  var $rtfeldman$elm_css$Html$Styled$Attributes$src = function(url) {
    return A2($rtfeldman$elm_css$Html$Styled$Attributes$stringProperty, "src", url);
  };
  var $author$project$IIIF$Manifest$toHomepage = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.cd;
    }
  );
  var $author$project$IIIF$Manifest$toLogo = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.ci;
    }
  );
  var $author$project$IIIF$Manifest$toProvider = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.eZ;
    }
  );
  var $author$project$View$ManifestInfoModal$viewLogoBlock = function(manifest) {
    var _v0 = (function() {
      var _v1 = A2(
        $elm$core$Maybe$andThen,
        $elm$core$List$head,
        $author$project$IIIF$Manifest$toProvider(manifest)
      );
      if (!_v1.$) {
        var provider = _v1.a;
        return _Utils_Tuple2(
          $author$project$View$ManifestInfoModal$providerLogo(provider),
          $author$project$View$ManifestInfoModal$providerHomepage(provider)
        );
      } else {
        return _Utils_Tuple2(
          $author$project$IIIF$Manifest$toLogo(manifest),
          A2(
            $elm$core$Maybe$andThen,
            $elm$core$List$head,
            $author$project$IIIF$Manifest$toHomepage(manifest)
          )
        );
      }
    })();
    var logoImage = _v0.a;
    var homepageLink = _v0.b;
    var logoUrl = A2(
      $elm$core$Maybe$map,
      A2(
        $elm$core$Basics$composeR,
        function($) {
          return $.f2;
        },
        A2(
          $elm$core$Basics$composeR,
          $author$project$IIIF$Image$setImageUriSize(
            $author$project$IIIF$Image$WidthOnlySize(256)
          ),
          $author$project$IIIF$Image$createIiifImageAddress
        )
      ),
      logoImage
    );
    return A2(
      $author$project$View$Helpers$viewIf,
      A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_Nil,
        _List_fromArray(
          [
            A2(
              $author$project$View$Helpers$viewMaybe,
              function(url) {
                return A2(
                  $rtfeldman$elm_css$Html$Styled$img,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$manifestInfoLogo),
                      $rtfeldman$elm_css$Html$Styled$Attributes$src(url),
                      $rtfeldman$elm_css$Html$Styled$Attributes$alt("Manifest logo")
                    ]
                  ),
                  _List_Nil
                );
              },
              logoUrl
            ),
            A2(
              $author$project$View$Helpers$viewMaybe,
              function(page) {
                var labelText = A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, page.f8);
                return A2(
                  $rtfeldman$elm_css$Html$Styled$a,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$href(page.f2),
                      $rtfeldman$elm_css$Html$Styled$Attributes$target("_blank"),
                      $rtfeldman$elm_css$Html$Styled$Attributes$rel("noopener noreferrer")
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text(labelText)
                    ]
                  )
                );
              },
              homepageLink
            )
          ]
        )
      ),
      !_Utils_eq(logoUrl, $elm$core$Maybe$Nothing) || !_Utils_eq(homepageLink, $elm$core$Maybe$Nothing)
    );
  };
  var $author$project$Styles$metadataItem = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A2($rtfeldman$elm_css$Css$property, "gap", "4px")
    ]
  );
  var $rtfeldman$elm_css$Css$textTransform = $rtfeldman$elm_css$Css$prop1("text-transform");
  var $rtfeldman$elm_css$Css$uppercase = { aT: 0, g8: "uppercase" };
  var $author$project$Styles$metadataLabel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$textTransform($rtfeldman$elm_css$Css$uppercase),
      A2($rtfeldman$elm_css$Css$property, "letter-spacing", "0.05em")
    ]
  );
  var $author$project$Styles$metadataValue = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$lineHeight(
        $rtfeldman$elm_css$Css$num(1.4)
      )
    ]
  );
  var $author$project$View$ManifestInfoModal$viewRow = function(_v0) {
    var labelText = _v0.a;
    var valueNode = _v0.b;
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataItem)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataLabel)
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(labelText)
              ]
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataValue)
              ]
            ),
            _List_fromArray(
              [valueNode]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$ManifestInfoModal$viewBody = F2(
    function(model, maybeManifest) {
      var rows = A2(
        $elm$core$Maybe$withDefault,
        _List_fromArray(
          [
            _Utils_Tuple2(
              "Manifest",
              $rtfeldman$elm_css$Html$Styled$text("Not loaded")
            )
          ]
        ),
        A2(
          $elm$core$Maybe$map,
          function(m) {
            return A2($author$project$View$ManifestInfoModal$buildRows, model, m);
          },
          maybeManifest
        )
      );
      var logoBlock = A2($author$project$View$Helpers$viewMaybe, $author$project$View$ManifestInfoModal$viewLogoBlock, maybeManifest);
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css(
              _Utils_ap($author$project$Styles$modalBody, $author$project$Styles$modalBodyTwoColumn)
            )
          ]
        ),
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataBody)
                ]
              ),
              A2($elm$core$List$map, $author$project$View$ManifestInfoModal$viewRow, rows)
            ),
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$manifestInfoLogoWrap)
                ]
              ),
              _List_fromArray(
                [logoBlock]
              )
            )
          ]
        )
      );
    }
  );
  var $author$project$Msg$UserClickedCloseManifestInfo = { $: 23 };
  var $rtfeldman$elm_css$Svg$Styled$Attributes$d = $rtfeldman$elm_css$VirtualDom$Styled$attribute("d");
  var $rtfeldman$elm_css$Svg$Styled$Attributes$fill = $rtfeldman$elm_css$VirtualDom$Styled$attribute("fill");
  var $rtfeldman$elm_css$Svg$Styled$Attributes$height = $rtfeldman$elm_css$VirtualDom$Styled$attribute("height");
  var $rtfeldman$elm_css$VirtualDom$Styled$NodeNS = F4(
    function(a, b, c, d) {
      return { $: 1, a, b, c, d };
    }
  );
  var $rtfeldman$elm_css$VirtualDom$Styled$nodeNS = $rtfeldman$elm_css$VirtualDom$Styled$NodeNS;
  var $rtfeldman$elm_css$Svg$Styled$node = $rtfeldman$elm_css$VirtualDom$Styled$nodeNS("http://www.w3.org/2000/svg");
  var $rtfeldman$elm_css$Svg$Styled$svg = $rtfeldman$elm_css$Svg$Styled$node("svg");
  var $rtfeldman$elm_css$Svg$Styled$Attributes$viewBox = $rtfeldman$elm_css$VirtualDom$Styled$attribute("viewBox");
  var $rtfeldman$elm_css$Svg$Styled$Attributes$width = $rtfeldman$elm_css$VirtualDom$Styled$attribute("width");
  var $author$project$View$Icons$icon = F2(
    function(viewBoxValue, children) {
      return A2(
        $rtfeldman$elm_css$Svg$Styled$svg,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Svg$Styled$Attributes$viewBox(viewBoxValue),
            $rtfeldman$elm_css$Svg$Styled$Attributes$width("100%"),
            $rtfeldman$elm_css$Svg$Styled$Attributes$height("100%"),
            $rtfeldman$elm_css$Svg$Styled$Attributes$fill("currentColor")
          ]
        ),
        children
      );
    }
  );
  var $rtfeldman$elm_css$Svg$Styled$path = $rtfeldman$elm_css$Svg$Styled$node("path");
  var $author$project$View$Icons$close = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M64 80c-8.8 0-16 7.2-16 16V416c0 8.8 7.2 16 16 16H448c8.8 0 16-7.2 16-16V96c0-8.8-7.2-16-16-16H64zM0 96C0 60.7 28.7 32 64 32H448c35.3 0 64 28.7 64 64V416c0 35.3-28.7 64-64 64H64c-35.3 0-64-28.7-64-64V96zm175 79c9.4-9.4 24.6-9.4 33.9 0l47 47 47-47c9.4-9.4 24.6-9.4 33.9 0s9.4 24.6 0 33.9l-47 47 47 47c9.4 9.4 9.4 24.6 0 33.9s-24.6 9.4-33.9 0l-47-47-47 47c-9.4 9.4-24.6 9.4-33.9 0s-9.4-24.6 0-33.9l47-47-47-47c-9.4-9.4-9.4-24.6 0-33.9z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$Styles$modalActions = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      A2($rtfeldman$elm_css$Css$property, "gap", "8px")
    ]
  );
  var $rtfeldman$elm_css$Css$spaceBetween = $rtfeldman$elm_css$Css$prop1("space-between");
  var $author$project$Styles$modalHeader = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$spaceBetween),
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      A4(
        $rtfeldman$elm_css$Css$padding4,
        $rtfeldman$elm_css$Css$px(16),
        $rtfeldman$elm_css$Css$px(20),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(20)
      )
    ]
  );
  var $author$project$Styles$modalTitle = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      )
    ]
  );
  var $rtfeldman$elm_css$Css$outline3 = $rtfeldman$elm_css$Css$prop3("outline");
  var $author$project$Styles$canvasToolbarButton = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.au),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.au
      ),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(80)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$px(40)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(4)
      ),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer),
      A2(
        $rtfeldman$elm_css$Css$pseudoClass,
        "focus-visible",
        _List_fromArray(
          [
            A3(
              $rtfeldman$elm_css$Css$outline3,
              $rtfeldman$elm_css$Css$px(2),
              $rtfeldman$elm_css$Css$solid,
              $author$project$Theme$theme.bi
            ),
            A2($rtfeldman$elm_css$Css$property, "outline-offset", "2px")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Css$pseudoClass,
        "hover",
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq)
          ]
        )
      )
    ]
  );
  var $rtfeldman$elm_css$Css$notAllowed = { d: 0, g8: "not-allowed" };
  var $rtfeldman$elm_css$Css$opacity = $rtfeldman$elm_css$Css$prop1("opacity");
  var $author$project$Styles$canvasToolbarButtonDisabled = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$opacity(
        $rtfeldman$elm_css$Css$num(0.4)
      ),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$notAllowed),
      A2(
        $rtfeldman$elm_css$Css$pseudoClass,
        "hover",
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq)
          ]
        )
      )
    ]
  );
  var $author$project$Styles$canvasToolbarItem = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "gap", "4px"),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(80)
      )
    ]
  );
  var $author$project$Styles$canvasToolbarLabel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.aJ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(500)
      )
    ]
  );
  var $author$project$Styles$canvasToolbarLabelFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aa)
    ]
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$boolProperty = F2(
    function(key, bool) {
      return A2(
        $rtfeldman$elm_css$VirtualDom$Styled$property,
        key,
        $elm$json$Json$Encode$bool(bool)
      );
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$disabled = $rtfeldman$elm_css$Html$Styled$Attributes$boolProperty("disabled");
  var $rtfeldman$elm_css$Html$Styled$Attributes$title = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("title");
  var $author$project$View$Helpers$viewButton = function(config) {
    var labelStyles = config.eC ? _Utils_ap($author$project$Styles$canvasToolbarLabel, $author$project$Styles$canvasToolbarLabelFullscreen) : $author$project$Styles$canvasToolbarLabel;
    var buttonStyles = (function() {
      var _v1 = config.dz;
      if (!_v1.$) {
        return $author$project$Styles$canvasToolbarButton;
      } else {
        return _Utils_ap($author$project$Styles$canvasToolbarButton, $author$project$Styles$canvasToolbarButtonDisabled);
      }
    })();
    var baseAttrs = _List_fromArray(
      [
        $rtfeldman$elm_css$Html$Styled$Attributes$css(buttonStyles),
        $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
        $rtfeldman$elm_css$Html$Styled$Attributes$title(config.f8)
      ]
    );
    var buttonAttrs = (function() {
      var _v0 = config.dz;
      if (!_v0.$) {
        var msg = _v0.a;
        return A2(
          $elm$core$List$cons,
          $rtfeldman$elm_css$Html$Styled$Events$onClick(msg),
          baseAttrs
        );
      } else {
        return A2(
          $elm$core$List$cons,
          $rtfeldman$elm_css$Html$Styled$Attributes$disabled(true),
          baseAttrs
        );
      }
    })();
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$canvasToolbarItem)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$button,
            buttonAttrs,
            _List_fromArray(
              [config.eu]
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css(labelStyles)
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(config.f8)
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$ManifestInfoModal$viewHeader = function(_v0) {
    var fullscreen = _v0.b9;
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalHeader)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalTitle)
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text("Manifest Info")
              ]
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalActions)
              ]
            ),
            _List_fromArray(
              [
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$close,
                    eC: fullscreen,
                    f8: "Close",
                    dz: $elm$core$Maybe$Just($author$project$Msg$UserClickedCloseManifestInfo)
                  }
                )
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$ManifestInfoModal$viewManifestInfoModal = function(model) {
    return A2(
      $author$project$View$Helpers$viewIf,
      A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalOverlay)
          ]
        ),
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(
                    _Utils_ap($author$project$Styles$modal, $author$project$Styles$modalNarrow)
                  )
                ]
              ),
              _List_fromArray(
                [
                  $author$project$View$ManifestInfoModal$viewHeader(model),
                  A2(
                    $author$project$View$ManifestInfoModal$viewBody,
                    model,
                    $author$project$View$ManifestInfoModal$currentManifest(model)
                  )
                ]
              )
            )
          ]
        )
      ),
      model.dr
    );
  };
  var $author$project$Styles$appTitle = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.en),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      ),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(12)
      ),
      $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$left),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD)
    ]
  );
  var $author$project$Styles$appTitleFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aa)
    ]
  );
  var $author$project$View$currentManifest = function(model) {
    var _v0 = model.O;
    switch (_v0.$) {
      case 2:
        var manifest = _v0.a;
        return $elm$core$Maybe$Just(manifest);
      case 3:
        var _v1 = model.aR;
        if (_v1.$ === 2) {
          var manifest = _v1.a;
          return $elm$core$Maybe$Just(manifest);
        } else {
          return $elm$core$Maybe$Nothing;
        }
      default:
        return $elm$core$Maybe$Nothing;
    }
  };
  var $rtfeldman$elm_css$Html$Styled$h1 = $rtfeldman$elm_css$Html$Styled$node("h1");
  var $author$project$IIIF$Manifest$toLabel = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.f8;
    }
  );
  var $author$project$View$viewManifestTitle = function(model) {
    return A2(
      $author$project$View$Helpers$viewIf,
      A2(
        $author$project$View$Helpers$viewMaybe,
        function(manifest) {
          var labelText = A2(
            $author$project$IIIF$Language$extractLabelFromLanguageMap,
            0,
            $author$project$IIIF$Manifest$toLabel(manifest)
          );
          return A2(
            $author$project$View$Helpers$viewIf,
            A2(
              $rtfeldman$elm_css$Html$Styled$h1,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(
                    model.b9 ? _Utils_ap($author$project$Styles$appTitle, $author$project$Styles$appTitleFullscreen) : $author$project$Styles$appTitle
                  )
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text(labelText)
                ]
              )
            ),
            !$elm$core$String$isEmpty(labelText)
          );
        },
        $author$project$View$currentManifest(model)
      ),
      model.cJ
    );
  };
  var $author$project$Styles$modalBodyFullscreen = $author$project$Styles$fullscreenBody;
  var $author$project$Styles$modalBodyNoGap = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "gap", "0")
    ]
  );
  var $author$project$Styles$modalBodyWithChoices = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "grid-template-columns", "120px minmax(0, 1fr) 240px")
    ]
  );
  var $author$project$Styles$modalFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(0)
      ),
      A2($rtfeldman$elm_css$Css$property, "width", "100vw"),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$vh(100)
      ),
      $rtfeldman$elm_css$Css$maxHeight(
        $rtfeldman$elm_css$Css$vh(100)
      )
    ]
  );
  var $author$project$Styles$modalOverlayFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $author$project$Styles$modalPageView = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$vh(80)
      ),
      $rtfeldman$elm_css$Css$maxHeight(
        $rtfeldman$elm_css$Css$vh(80)
      )
    ]
  );
  var $author$project$Styles$modalViewer = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$hidden),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.au
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      )
    ]
  );
  var $author$project$Styles$modalViewerFullscreen = $author$project$Styles$panelFullscreen;
  var $author$project$View$PageViewModal$modalStylesFor = function(fullscreen) {
    return fullscreen ? {
      d0: _Utils_ap(
        $author$project$Styles$modalBody,
        _Utils_ap($author$project$Styles$modalBodyFullscreen, $author$project$Styles$modalBodyNoGap)
      ),
      bp: _Utils_ap(
        $author$project$Styles$modalBody,
        _Utils_ap(
          $author$project$Styles$modalBodyFullscreen,
          _Utils_ap($author$project$Styles$modalBodyWithChoices, $author$project$Styles$modalBodyNoGap)
        )
      ),
      ck: _Utils_ap($author$project$Styles$modal, $author$project$Styles$modalFullscreen),
      cr: _Utils_ap($author$project$Styles$modalOverlay, $author$project$Styles$modalOverlayFullscreen),
      bP: _Utils_ap($author$project$Styles$modalViewer, $author$project$Styles$modalViewerFullscreen)
    } : {
      d0: _Utils_ap($author$project$Styles$modalBody, $author$project$Styles$modalBodyNoGap),
      bp: _Utils_ap(
        $author$project$Styles$modalBody,
        _Utils_ap($author$project$Styles$modalBodyWithChoices, $author$project$Styles$modalBodyNoGap)
      ),
      ck: _Utils_ap($author$project$Styles$modal, $author$project$Styles$modalPageView),
      cr: $author$project$Styles$modalOverlay,
      bP: $author$project$Styles$modalViewer
    };
  };
  var $author$project$Styles$modalBodyNoSidebar = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "grid-template-columns", "minmax(0, 1fr)")
    ]
  );
  var $author$project$Styles$modalBodyWithChoicesNoSidebar = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "grid-template-columns", "120px minmax(0, 1fr)")
    ]
  );
  var $author$project$Styles$modalViewerOuterLeft = _List_fromArray(
    [
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(6)
      )
    ]
  );
  var $author$project$Styles$pageViewChoicesSidebar = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at),
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(8)
      ),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$auto),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A2($rtfeldman$elm_css$Css$property, "gap", "8px")
    ]
  );
  var $author$project$Msg$UserClickedPageViewImageChoice = function(a) {
    return { $: 45, a };
  };
  var $author$project$Styles$darkListItemBase = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      A2(
        $rtfeldman$elm_css$Css$pseudoClass,
        "focus-visible",
        _List_fromArray(
          [
            A3(
              $rtfeldman$elm_css$Css$outline3,
              $rtfeldman$elm_css$Css$px(2),
              $rtfeldman$elm_css$Css$solid,
              $author$project$Theme$theme.bi
            ),
            A2($rtfeldman$elm_css$Css$property, "outline-offset", "2px")
          ]
        )
      )
    ]
  );
  var $author$project$Styles$pageViewChoiceItem = _Utils_ap(
    $author$project$Styles$darkListItemBase,
    _List_fromArray(
      [
        A3(
          $rtfeldman$elm_css$Css$border3,
          $rtfeldman$elm_css$Css$px(2),
          $rtfeldman$elm_css$Css$solid,
          $rtfeldman$elm_css$Css$transparent
        ),
        $rtfeldman$elm_css$Css$displayFlex,
        $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
        A2($rtfeldman$elm_css$Css$property, "gap", "4px"),
        A2(
          $rtfeldman$elm_css$Css$pseudoClass,
          "hover",
          _List_fromArray(
            [
              $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at)
            ]
          )
        )
      ]
    )
  );
  var $rtfeldman$elm_css$Css$borderColor = function(c) {
    return A2($rtfeldman$elm_css$Css$property, "border-color", c.g8);
  };
  var $author$project$Styles$pageViewChoiceItemActive = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$borderColor($author$project$Theme$theme.cZ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at)
    ]
  );
  var $author$project$Styles$pageViewChoiceLabel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.eo),
      $rtfeldman$elm_css$Css$lineHeight(
        $rtfeldman$elm_css$Css$num(1.2)
      ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      A2($rtfeldman$elm_css$Css$property, "overflow", "hidden"),
      A2($rtfeldman$elm_css$Css$property, "text-overflow", "ellipsis"),
      A2($rtfeldman$elm_css$Css$property, "white-space", "nowrap")
    ]
  );
  var $rtfeldman$elm_css$Css$block = { o: 0, g8: "block" };
  var $author$project$Styles$imageThumb = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$display($rtfeldman$elm_css$Css$block),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$height($rtfeldman$elm_css$Css$auto),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(3)
      )
    ]
  );
  var $author$project$Styles$pageViewChoiceThumb = $author$project$Styles$imageThumb;
  var $rtfeldman$elm_css$Html$Styled$span = $rtfeldman$elm_css$Html$Styled$node("span");
  var $author$project$View$PageViewModal$viewImageChoiceItem = F3(
    function(selectedIndex, index, image) {
      var isActive = _Utils_eq(index, selectedIndex);
      var itemStyles = isActive ? _Utils_ap($author$project$Styles$pageViewChoiceItem, $author$project$Styles$pageViewChoiceItemActive) : $author$project$Styles$pageViewChoiceItem;
      return A2(
        $rtfeldman$elm_css$Html$Styled$button,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css(itemStyles),
            $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
            $rtfeldman$elm_css$Html$Styled$Events$onClick(
              $author$project$Msg$UserClickedPageViewImageChoice(index)
            )
          ]
        ),
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$img,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$pageViewChoiceThumb),
                  $rtfeldman$elm_css$Html$Styled$Attributes$src(image.fm),
                  $rtfeldman$elm_css$Html$Styled$Attributes$alt(image.f8)
                ]
              ),
              _List_Nil
            ),
            A2(
              $rtfeldman$elm_css$Html$Styled$span,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$pageViewChoiceLabel)
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text(image.f8)
                ]
              )
            )
          ]
        )
      );
    }
  );
  var $author$project$View$PageViewModal$viewImageChoicesSidebar = F2(
    function(images, selectedIndex) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$pageViewChoicesSidebar)
          ]
        ),
        A2(
          $elm$core$List$indexedMap,
          $author$project$View$PageViewModal$viewImageChoiceItem(selectedIndex),
          images
        )
      );
    }
  );
  var $rtfeldman$elm_css$Css$borderRight3 = $rtfeldman$elm_css$Css$prop3("border-right");
  var $rtfeldman$elm_css$Css$borderTop3 = $rtfeldman$elm_css$Css$prop3("border-top");
  var $author$project$Styles$modalSidebar = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aa),
      A3(
        $rtfeldman$elm_css$Css$borderTop3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      ),
      A3(
        $rtfeldman$elm_css$Css$borderRight3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      ),
      A3(
        $rtfeldman$elm_css$Css$borderBottom3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      ),
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(16)
      ),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$auto)
    ]
  );
  var $author$project$Msg$UserUpdatedFilterFloat = F2(
    function(a, b) {
      return { $: 36, a, b };
    }
  );
  var $author$project$Msg$UserUpdatedFilterInt = F2(
    function(a, b) {
      return { $: 35, a, b };
    }
  );
  var $author$project$View$PageViewModal$colorAdjustToggleRanges = function(model) {
    return _List_fromArray(
      [
        {
          F: model.el.c4,
          o: $elm$core$String$fromInt(model.el.bW),
          f8: "Brightness",
          l: "255",
          m: "-255",
          q: $author$project$Msg$UserUpdatedFilterInt(2),
          I: 1,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.bW)
        },
        {
          F: model.el.dd,
          o: $elm$core$String$fromFloat(model.el.b4),
          f8: "Contrast",
          l: "4",
          m: "0",
          q: $author$project$Msg$UserUpdatedFilterFloat(1),
          I: 8,
          s: $elm$core$Maybe$Just("0.1"),
          g8: $elm$core$String$fromFloat(model.el.b4)
        },
        {
          F: model.el.dl,
          o: $elm$core$String$fromFloat(model.el.ca),
          f8: "Gamma",
          l: "4",
          m: "0.1",
          q: $author$project$Msg$UserUpdatedFilterFloat(2),
          I: 11,
          s: $elm$core$Maybe$Just("0.1"),
          g8: $elm$core$String$fromFloat(model.el.ca)
        },
        {
          F: model.el.dG,
          o: $elm$core$String$fromInt(model.el.cH),
          f8: "Saturation",
          l: "100",
          m: "-100",
          q: $author$project$Msg$UserUpdatedFilterInt(11),
          I: 19,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.cH)
        },
        {
          F: model.el.dR,
          o: $elm$core$String$fromInt(model.el.cU),
          f8: "Vibrance",
          l: "100",
          m: "-100",
          q: $author$project$Msg$UserUpdatedFilterInt(13),
          I: 22,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.cU)
        },
        {
          F: model.el.dn,
          o: $elm$core$String$fromInt(model.el.ce),
          f8: "Hue",
          l: "100",
          m: "-100",
          q: $author$project$Msg$UserUpdatedFilterInt(8),
          I: 13,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.ce)
        },
        {
          F: model.el.c7,
          o: $elm$core$String$fromInt(model.el.bZ),
          f8: "Red",
          l: "100",
          m: "-100",
          q: $author$project$Msg$UserUpdatedFilterInt(5),
          I: 4,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.bZ)
        },
        {
          F: model.el.c6,
          o: $elm$core$String$fromInt(model.el.bY),
          f8: "Green",
          l: "100",
          m: "-100",
          q: $author$project$Msg$UserUpdatedFilterInt(4),
          I: 3,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.bY)
        },
        {
          F: model.el.c5,
          o: $elm$core$String$fromInt(model.el.bX),
          f8: "Blue",
          l: "100",
          m: "-100",
          q: $author$project$Msg$UserUpdatedFilterInt(3),
          I: 2,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.bX)
        }
      ]
    );
  };
  var $author$project$Msg$UserToggledFilterGroup = function(a) {
    return { $: 46, a };
  };
  var $rtfeldman$elm_css$Css$paddingBottom = $rtfeldman$elm_css$Css$prop1("padding-bottom");
  var $author$project$Styles$filterGroup = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(12)
      ),
      $rtfeldman$elm_css$Css$paddingBottom(
        $rtfeldman$elm_css$Css$px(12)
      ),
      A3(
        $rtfeldman$elm_css$Css$borderBottom3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      )
    ]
  );
  var $author$project$Styles$filterTitle = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.aJ),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      ),
      $rtfeldman$elm_css$Css$textTransform($rtfeldman$elm_css$Css$uppercase),
      A2($rtfeldman$elm_css$Css$property, "letter-spacing", "0.08em"),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(8)
      )
    ]
  );
  var $author$project$Styles$filterTitleButton = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($rtfeldman$elm_css$Css$transparent),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$solid,
        $rtfeldman$elm_css$Css$transparent
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$left),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "gap", "8px")
    ]
  );
  var $author$project$Styles$filterTitleCollapsed = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $rtfeldman$elm_css$Css$borderLeft3 = $rtfeldman$elm_css$Css$prop3("border-left");
  var $rtfeldman$elm_css$Css$inlineBlock = { o: 0, g8: "inline-block" };
  var $author$project$Styles$filterTitleIcon = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$display($rtfeldman$elm_css$Css$inlineBlock),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$px(0)
      ),
      A3(
        $rtfeldman$elm_css$Css$borderTop3,
        $rtfeldman$elm_css$Css$px(4),
        $rtfeldman$elm_css$Css$solid,
        $rtfeldman$elm_css$Css$transparent
      ),
      A3(
        $rtfeldman$elm_css$Css$borderBottom3,
        $rtfeldman$elm_css$Css$px(4),
        $rtfeldman$elm_css$Css$solid,
        $rtfeldman$elm_css$Css$transparent
      ),
      A3(
        $rtfeldman$elm_css$Css$borderLeft3,
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.B
      ),
      A2($rtfeldman$elm_css$Css$property, "transition", "transform 150ms ease")
    ]
  );
  var $author$project$Styles$filterTitleIconExpanded = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "transform", "rotate(90deg)")
    ]
  );
  var $author$project$View$PageViewModal$viewFilterGroup = F4(
    function(model, groupId, title, items) {
      var isExpanded = A2($elm$core$Set$member, groupId, model.bu);
      var titleStyles = isExpanded ? $author$project$Styles$filterTitle : _Utils_ap($author$project$Styles$filterTitle, $author$project$Styles$filterTitleCollapsed);
      var iconStyles = isExpanded ? _Utils_ap($author$project$Styles$filterTitleIcon, $author$project$Styles$filterTitleIconExpanded) : $author$project$Styles$filterTitleIcon;
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterGroup)
          ]
        ),
        A2(
          $elm$core$List$cons,
          A2(
            $rtfeldman$elm_css$Html$Styled$button,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css(
                  _Utils_ap($author$project$Styles$filterTitleButton, titleStyles)
                ),
                $rtfeldman$elm_css$Html$Styled$Events$onClick(
                  $author$project$Msg$UserToggledFilterGroup(groupId)
                )
              ]
            ),
            _List_fromArray(
              [
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css(iconStyles)
                    ]
                  ),
                  _List_Nil
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_Nil,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text(title)
                    ]
                  )
                )
              ]
            )
          ),
          isExpanded ? items : _List_Nil
        )
      );
    }
  );
  var $author$project$Msg$UserToggledFilter = F2(
    function(a, b) {
      return { $: 15, a, b };
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$checked = $rtfeldman$elm_css$Html$Styled$Attributes$boolProperty("checked");
  var $author$project$Styles$filterRangeGroup = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A2($rtfeldman$elm_css$Css$property, "gap", "6px"),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(10)
      )
    ]
  );
  var $author$project$Styles$filterRangeHeader = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$spaceBetween),
      A2($rtfeldman$elm_css$Css$property, "gap", "8px")
    ]
  );
  var $author$project$Styles$filterToggle = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "gap", "8px"),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.bw),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(8)
      )
    ]
  );
  var $author$project$Styles$filterToggleInline = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(0)
      )
    ]
  );
  var $rtfeldman$elm_css$Css$right = $rtfeldman$elm_css$Css$prop1("right");
  var $author$project$Styles$filterValue = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.aJ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(40)
      ),
      $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$right)
    ]
  );
  var $rtfeldman$elm_css$Html$Styled$input = $rtfeldman$elm_css$Html$Styled$node("input");
  var $rtfeldman$elm_css$Html$Styled$label = $rtfeldman$elm_css$Html$Styled$node("label");
  var $rtfeldman$elm_css$Html$Styled$Events$targetChecked = A2(
    $elm$json$Json$Decode$at,
    _List_fromArray(
      ["target", "checked"]
    ),
    $elm$json$Json$Decode$bool
  );
  var $rtfeldman$elm_css$Html$Styled$Events$onCheck = function(tagger) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$Events$on,
      "change",
      A2($elm$json$Json$Decode$map, tagger, $rtfeldman$elm_css$Html$Styled$Events$targetChecked)
    );
  };
  var $author$project$Styles$filterRangeInput = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      )
    ]
  );
  var $rtfeldman$elm_css$Html$Styled$Attributes$max = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("max");
  var $rtfeldman$elm_css$Html$Styled$Attributes$min = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("min");
  var $rtfeldman$elm_css$Html$Styled$Events$alwaysStop = function(x) {
    return _Utils_Tuple2(x, true);
  };
  var $elm$virtual_dom$VirtualDom$MayStopPropagation = function(a) {
    return { $: 1, a };
  };
  var $rtfeldman$elm_css$Html$Styled$Events$stopPropagationOn = F2(
    function(event, decoder) {
      return A2(
        $rtfeldman$elm_css$VirtualDom$Styled$on,
        event,
        $elm$virtual_dom$VirtualDom$MayStopPropagation(decoder)
      );
    }
  );
  var $rtfeldman$elm_css$Html$Styled$Events$targetValue = A2(
    $elm$json$Json$Decode$at,
    _List_fromArray(
      ["target", "value"]
    ),
    $elm$json$Json$Decode$string
  );
  var $rtfeldman$elm_css$Html$Styled$Events$onInput = function(tagger) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$Events$stopPropagationOn,
      "input",
      A2(
        $elm$json$Json$Decode$map,
        $rtfeldman$elm_css$Html$Styled$Events$alwaysStop,
        A2($elm$json$Json$Decode$map, tagger, $rtfeldman$elm_css$Html$Styled$Events$targetValue)
      )
    );
  };
  var $rtfeldman$elm_css$Html$Styled$Attributes$step = function(n) {
    return A2($rtfeldman$elm_css$Html$Styled$Attributes$stringProperty, "step", n);
  };
  var $rtfeldman$elm_css$Html$Styled$Attributes$value = $rtfeldman$elm_css$Html$Styled$Attributes$stringProperty("value");
  var $author$project$View$PageViewModal$viewRangeInput = F5(
    function(minValue, maxValue, stepValue, currentValue, onChange) {
      var baseAttrs = _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$type_("range"),
          $rtfeldman$elm_css$Html$Styled$Attributes$min(minValue),
          $rtfeldman$elm_css$Html$Styled$Attributes$max(maxValue),
          $rtfeldman$elm_css$Html$Styled$Attributes$value(currentValue),
          $rtfeldman$elm_css$Html$Styled$Events$onInput(onChange)
        ]
      );
      var attrs = (function() {
        if (!stepValue.$) {
          var stepSize = stepValue.a;
          return A2(
            $elm$core$List$cons,
            $rtfeldman$elm_css$Html$Styled$Attributes$step(stepSize),
            baseAttrs
          );
        } else {
          return baseAttrs;
        }
      })();
      return A2(
        $rtfeldman$elm_css$Html$Styled$input,
        A2(
          $elm$core$List$cons,
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeInput),
          attrs
        ),
        _List_Nil
      );
    }
  );
  var $author$project$View$PageViewModal$viewToggleRangeRow = function(config) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeGroup)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeHeader)
              ]
            ),
            _List_fromArray(
              [
                A2(
                  $rtfeldman$elm_css$Html$Styled$label,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css(
                        _Utils_ap($author$project$Styles$filterToggle, $author$project$Styles$filterToggleInline)
                      )
                    ]
                  ),
                  _List_fromArray(
                    [
                      A2(
                        $rtfeldman$elm_css$Html$Styled$input,
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$Attributes$type_("checkbox"),
                            $rtfeldman$elm_css$Html$Styled$Attributes$checked(config.F),
                            $rtfeldman$elm_css$Html$Styled$Events$onCheck(
                              $author$project$Msg$UserToggledFilter(config.I)
                            )
                          ]
                        ),
                        _List_Nil
                      ),
                      $rtfeldman$elm_css$Html$Styled$text(config.f8)
                    ]
                  )
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterValue)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text(config.o)
                    ]
                  )
                )
              ]
            )
          ),
          A5($author$project$View$PageViewModal$viewRangeInput, config.m, config.l, config.s, config.g8, config.q)
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$viewColorAdjustGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "color-adjust",
      "Color Adjust",
      A2(
        $elm$core$List$map,
        $author$project$View$PageViewModal$viewToggleRangeRow,
        $author$project$View$PageViewModal$colorAdjustToggleRanges(model)
      )
    );
  };
  var $author$project$Msg$UserUpdatedFilterString = F2(
    function(a, b) {
      return { $: 37, a, b };
    }
  );
  var $rtfeldman$elm_css$Html$Styled$option = $rtfeldman$elm_css$Html$Styled$node("option");
  var $author$project$View$PageViewModal$colormapPresets = _List_fromArray(
    [
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("gray")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Gray")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("hot")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Hot")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("cool")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Cool")
          ]
        )
      )
    ]
  );
  var $author$project$Styles$filterRow = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexWrap($rtfeldman$elm_css$Css$wrap),
      A2($rtfeldman$elm_css$Css$property, "gap", "8px"),
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(8)
      )
    ]
  );
  var $author$project$View$PageViewModal$viewFilterRow = function(items) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRow)
        ]
      ),
      items
    );
  };
  var $author$project$Styles$filterLabel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.aJ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B)
    ]
  );
  var $author$project$View$PageViewModal$viewRangeRow = function(config) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeGroup)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeHeader)
              ]
            ),
            _List_fromArray(
              [
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterLabel)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text(config.f8)
                    ]
                  )
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterValue)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text(config.o)
                    ]
                  )
                )
              ]
            )
          ),
          A5($author$project$View$PageViewModal$viewRangeInput, config.m, config.l, config.s, config.g8, config.q)
        ]
      )
    );
  };
  var $author$project$Styles$filterSelect = _List_fromArray(
    [
      A2(
        $rtfeldman$elm_css$Css$padding2,
        $rtfeldman$elm_css$Css$px(4),
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(4)
      ),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aa),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.aJ)
    ]
  );
  var $rtfeldman$elm_css$Html$Styled$select = $rtfeldman$elm_css$Html$Styled$node("select");
  var $author$project$View$PageViewModal$viewSelect = F3(
    function(currentValue, onChange, options) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$select,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterSelect),
            $rtfeldman$elm_css$Html$Styled$Events$onInput(onChange),
            $rtfeldman$elm_css$Html$Styled$Attributes$value(currentValue)
          ]
        ),
        options
      );
    }
  );
  var $author$project$View$PageViewModal$viewToggle = F3(
    function(labelText, isChecked, toggle) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$label,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterToggle)
          ]
        ),
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$input,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$type_("checkbox"),
                  $rtfeldman$elm_css$Html$Styled$Attributes$checked(isChecked),
                  $rtfeldman$elm_css$Html$Styled$Events$onCheck(
                    $author$project$Msg$UserToggledFilter(toggle)
                  )
                ]
              ),
              _List_Nil
            ),
            $rtfeldman$elm_css$Html$Styled$text(labelText)
          ]
        )
      );
    }
  );
  var $author$project$View$PageViewModal$viewColormapGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "colormap",
      "Colormap",
      _List_fromArray(
        [
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A3($author$project$View$PageViewModal$viewToggle, "Colormap", model.el.db, 5),
                A3(
                  $author$project$View$PageViewModal$viewSelect,
                  model.el.b3,
                  $author$project$Msg$UserUpdatedFilterString(0),
                  $author$project$View$PageViewModal$colormapPresets
                )
              ]
            )
          ),
          $author$project$View$PageViewModal$viewRangeRow(
            {
              o: $elm$core$String$fromInt(model.el.b2),
              f8: "Center",
              l: "255",
              m: "0",
              q: $author$project$Msg$UserUpdatedFilterInt(6),
              s: $elm$core$Maybe$Nothing,
              g8: $elm$core$String$fromInt(model.el.b2)
            }
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$convolutionPresets = _List_fromArray(
    [
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("sharpen")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Sharpen")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("blur")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Blur")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("edge")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Edge")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("emboss")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Emboss")
          ]
        )
      )
    ]
  );
  var $author$project$View$PageViewModal$viewConvolutionGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "convolution",
      "Convolution",
      _List_fromArray(
        [
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A3($author$project$View$PageViewModal$viewToggle, "Kernel", model.el.de, 9),
                A3(
                  $author$project$View$PageViewModal$viewSelect,
                  model.el.b5,
                  $author$project$Msg$UserUpdatedFilterString(3),
                  $author$project$View$PageViewModal$convolutionPresets
                )
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$adaptiveOffsetRange = function(model) {
    return {
      o: $elm$core$String$fromInt(model.el.bR),
      f8: "Offset",
      l: "50",
      m: "-50",
      q: $author$project$Msg$UserUpdatedFilterInt(0),
      s: $elm$core$Maybe$Just("1"),
      g8: $elm$core$String$fromInt(model.el.bR)
    };
  };
  var $author$project$View$PageViewModal$enhancementToggleRanges = function(model) {
    return _List_fromArray(
      [
        {
          F: model.el.dw,
          o: $elm$core$String$fromFloat(model.el.cn),
          f8: "Normalize",
          l: "2",
          m: "0",
          q: $author$project$Msg$UserUpdatedFilterFloat(3),
          I: 16,
          s: $elm$core$Maybe$Just("0.1"),
          g8: $elm$core$String$fromFloat(model.el.cn)
        },
        {
          F: model.el.dQ,
          o: $elm$core$String$fromFloat(model.el.cS),
          f8: "Unsharp",
          l: "3",
          m: "0",
          q: $author$project$Msg$UserUpdatedFilterFloat(7),
          I: 21,
          s: $elm$core$Maybe$Just("0.1"),
          g8: $elm$core$String$fromFloat(model.el.cS)
        },
        {
          F: model.el.c_,
          o: $elm$core$String$fromInt(model.el.bS),
          f8: "Adaptive",
          l: "51",
          m: "3",
          q: $author$project$Msg$UserUpdatedFilterInt(1),
          I: 0,
          s: $elm$core$Maybe$Just("2"),
          g8: $elm$core$String$fromInt(model.el.bS)
        }
      ]
    );
  };
  var $author$project$View$PageViewModal$viewEnhancementGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "enhancement",
      "Enhancement",
      _Utils_ap(
        A2(
          $elm$core$List$map,
          $author$project$View$PageViewModal$viewToggleRangeRow,
          $author$project$View$PageViewModal$enhancementToggleRanges(model)
        ),
        _List_fromArray(
          [
            $author$project$View$PageViewModal$viewRangeRow(
              $author$project$View$PageViewModal$adaptiveOffsetRange(model)
            )
          ]
        )
      )
    );
  };
  var $author$project$View$PageViewModal$morphKernelOptions = _List_fromArray(
    [
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("3")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("3x3")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("5")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("5x5")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("7")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("7x7")
          ]
        )
      )
    ]
  );
  var $author$project$View$PageViewModal$morphOperationOptions = _List_fromArray(
    [
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("erode")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Erode")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("dilate")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Dilate")
          ]
        )
      )
    ]
  );
  var $author$project$View$PageViewModal$viewMorphologyGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "morphology",
      "Morphology",
      _List_fromArray(
        [
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A3($author$project$View$PageViewModal$viewToggle, "Morph", model.el.dt, 15),
                A3(
                  $author$project$View$PageViewModal$viewSelect,
                  model.el.cm,
                  $author$project$Msg$UserUpdatedFilterString(4),
                  $author$project$View$PageViewModal$morphOperationOptions
                ),
                A3(
                  $author$project$View$PageViewModal$viewSelect,
                  $elm$core$String$fromInt(model.el.cl),
                  $author$project$Msg$UserUpdatedFilterInt(9),
                  $author$project$View$PageViewModal$morphKernelOptions
                )
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$pcaModes = _List_fromArray(
    [
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("pca-rgb")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("PCA (RGB)")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("pca1")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("PCA Component 1")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("pca2")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("PCA Component 2")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("pca3")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("PCA Component 3")
          ]
        )
      )
    ]
  );
  var $author$project$View$PageViewModal$viewPcaGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "pca",
      "PCA",
      _List_fromArray(
        [
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A3($author$project$View$PageViewModal$viewToggle, "PCA", model.el.dB, 17),
                A3(
                  $author$project$View$PageViewModal$viewSelect,
                  model.el.cv,
                  $author$project$Msg$UserUpdatedFilterString(5),
                  $author$project$View$PageViewModal$pcaModes
                )
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$pseudoColorModes = _List_fromArray(
    [
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("rg")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Red\u2013Green Diff")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("gb")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Green\u2013Blue Diff")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("rb")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Red\u2013Blue Diff")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("luma")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Luma False Color")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("cmy")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("CMY False Color")
          ]
        )
      ),
      A2(
        $rtfeldman$elm_css$Html$Styled$option,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$value("heat")
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text("Heat Map")
          ]
        )
      )
    ]
  );
  var $author$project$Styles$filterColorInput = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(42)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$px(28)
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(4)
      ),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aa)
    ]
  );
  var $author$project$View$PageViewModal$viewColorInput = F2(
    function(colorValue, onChange) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$input,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterColorInput),
            $rtfeldman$elm_css$Html$Styled$Attributes$type_("color"),
            $rtfeldman$elm_css$Html$Styled$Attributes$value(colorValue),
            $rtfeldman$elm_css$Html$Styled$Events$onInput(onChange)
          ]
        ),
        _List_Nil
      );
    }
  );
  var $author$project$View$PageViewModal$viewPseudoColorGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "pseudo-color",
      "Pseudo-color",
      _List_fromArray(
        [
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A3($author$project$View$PageViewModal$viewToggle, "Pseudo-color", model.el.dE, 18),
                A3(
                  $author$project$View$PageViewModal$viewSelect,
                  model.el.cy,
                  $author$project$Msg$UserUpdatedFilterString(6),
                  $author$project$View$PageViewModal$pseudoColorModes
                )
              ]
            )
          ),
          $author$project$View$PageViewModal$viewRangeRow(
            {
              o: $elm$core$String$fromFloat(model.el.cz),
              f8: "Red Weight",
              l: "2",
              m: "0",
              q: $author$project$Msg$UserUpdatedFilterFloat(6),
              s: $elm$core$Maybe$Just("0.01"),
              g8: $elm$core$String$fromFloat(model.el.cz)
            }
          ),
          $author$project$View$PageViewModal$viewRangeRow(
            {
              o: $elm$core$String$fromFloat(model.el.cx),
              f8: "Green Weight",
              l: "2",
              m: "0",
              q: $author$project$Msg$UserUpdatedFilterFloat(5),
              s: $elm$core$Maybe$Just("0.01"),
              g8: $elm$core$String$fromFloat(model.el.cx)
            }
          ),
          $author$project$View$PageViewModal$viewRangeRow(
            {
              o: $elm$core$String$fromFloat(model.el.cw),
              f8: "Blue Weight",
              l: "2",
              m: "0",
              q: $author$project$Msg$UserUpdatedFilterFloat(4),
              s: $elm$core$Maybe$Just("0.01"),
              g8: $elm$core$String$fromFloat(model.el.cw)
            }
          ),
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A3($author$project$View$PageViewModal$viewToggle, "Replace Color", model.el.c9, 6)
              ]
            )
          ),
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterLabel)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text("Source")
                    ]
                  )
                ),
                A2(
                  $author$project$View$PageViewModal$viewColorInput,
                  model.el.b$,
                  $author$project$Msg$UserUpdatedFilterString(1)
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterLabel)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text("Target")
                    ]
                  )
                ),
                A2(
                  $author$project$View$PageViewModal$viewColorInput,
                  model.el.b0,
                  $author$project$Msg$UserUpdatedFilterString(2)
                )
              ]
            )
          ),
          $author$project$View$PageViewModal$viewRangeRow(
            {
              o: $elm$core$String$fromInt(model.el.b1),
              f8: "Tolerance",
              l: "255",
              m: "0",
              q: $author$project$Msg$UserUpdatedFilterInt(7),
              s: $elm$core$Maybe$Just("1"),
              g8: $elm$core$String$fromInt(model.el.b1)
            }
          ),
          $author$project$View$PageViewModal$viewRangeRow(
            {
              o: $elm$core$String$fromFloat(model.el.b_),
              f8: "Strength",
              l: "1",
              m: "0",
              q: $author$project$Msg$UserUpdatedFilterFloat(0),
              s: $elm$core$Maybe$Just("0.01"),
              g8: $elm$core$String$fromFloat(model.el.b_)
            }
          ),
          $author$project$View$PageViewModal$viewFilterRow(
            _List_fromArray(
              [
                A3($author$project$View$PageViewModal$viewToggle, "Preserve Luminance", model.el.da, 7)
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$toneToggleRanges = function(model) {
    return _List_fromArray(
      [
        {
          F: model.el.dP,
          o: $elm$core$String$fromInt(model.el.cP),
          f8: "Threshold",
          l: "255",
          m: "0",
          q: $author$project$Msg$UserUpdatedFilterInt(12),
          I: 20,
          s: $elm$core$Maybe$Nothing,
          g8: $elm$core$String$fromInt(model.el.cP)
        }
      ]
    );
  };
  var $author$project$View$PageViewModal$viewToggleRows = function(items) {
    return A2(
      $elm$core$List$map,
      function(_v0) {
        var labelText = _v0.a;
        var isChecked = _v0.b;
        var toggle = _v0.c;
        return A3($author$project$View$PageViewModal$viewToggle, labelText, isChecked, toggle);
      },
      items
    );
  };
  var $author$project$View$PageViewModal$viewToneGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "tone",
      "Tone",
      _Utils_ap(
        $author$project$View$PageViewModal$viewToggleRows(
          _List_fromArray(
            [
              _Utils_Tuple3("Grayscale", model.el.dm, 12),
              _Utils_Tuple3("Invert", model.el.$7, 14)
            ]
          )
        ),
        A2(
          $elm$core$List$map,
          $author$project$View$PageViewModal$viewToggleRangeRow,
          $author$project$View$PageViewModal$toneToggleRanges(model)
        )
      )
    );
  };
  var $author$project$View$PageViewModal$viewMirrorRow = function(model) {
    return $author$project$View$PageViewModal$viewFilterRow(
      _List_fromArray(
        [
          A3($author$project$View$PageViewModal$viewToggle, "Mirror", model.el.di, 10)
        ]
      )
    );
  };
  var $author$project$Styles$filterRangeHeaderRight = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      A2($rtfeldman$elm_css$Css$property, "gap", "8px")
    ]
  );
  var $author$project$Styles$filterResetButton = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.eo),
      A2(
        $rtfeldman$elm_css$Css$padding2,
        $rtfeldman$elm_css$Css$px(2),
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      ),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(3)
      ),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      A2(
        $rtfeldman$elm_css$Css$pseudoClass,
        "hover",
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.X)
          ]
        )
      )
    ]
  );
  var $author$project$View$PageViewModal$viewRotationRow = function(model) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeGroup)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeHeader)
              ]
            ),
            _List_fromArray(
              [
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterLabel)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text("Rotation")
                    ]
                  )
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$span,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterRangeHeaderRight)
                    ]
                  ),
                  _List_fromArray(
                    [
                      A2(
                        $rtfeldman$elm_css$Html$Styled$span,
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterValue)
                          ]
                        ),
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$text(
                              $elm$core$String$fromInt(model.el.cD) + "\xB0"
                            )
                          ]
                        )
                      ),
                      A2(
                        $rtfeldman$elm_css$Html$Styled$button,
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$filterResetButton),
                            $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                            $rtfeldman$elm_css$Html$Styled$Events$onClick(
                              A2($author$project$Msg$UserUpdatedFilterInt, 10, "0")
                            )
                          ]
                        ),
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$text("Reset")
                          ]
                        )
                      )
                    ]
                  )
                )
              ]
            )
          ),
          A5(
            $author$project$View$PageViewModal$viewRangeInput,
            "-180",
            "180",
            $elm$core$Maybe$Just("1"),
            $elm$core$String$fromInt(model.el.cD),
            $author$project$Msg$UserUpdatedFilterInt(10)
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$viewTransformGroup = function(model) {
    return A4(
      $author$project$View$PageViewModal$viewFilterGroup,
      model,
      "transform",
      "Transform",
      _List_fromArray(
        [
          $author$project$View$PageViewModal$viewRotationRow(model),
          $author$project$View$PageViewModal$viewMirrorRow(model)
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$viewModalSidebar = function(model) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalSidebar)
        ]
      ),
      _List_fromArray(
        [
          $author$project$View$PageViewModal$viewTransformGroup(model),
          $author$project$View$PageViewModal$viewToneGroup(model),
          $author$project$View$PageViewModal$viewColorAdjustGroup(model),
          $author$project$View$PageViewModal$viewMorphologyGroup(model),
          $author$project$View$PageViewModal$viewConvolutionGroup(model),
          $author$project$View$PageViewModal$viewColormapGroup(model),
          $author$project$View$PageViewModal$viewPseudoColorGroup(model),
          $author$project$View$PageViewModal$viewPcaGroup(model),
          $author$project$View$PageViewModal$viewEnhancementGroup(model)
        ]
      )
    );
  };
  var $author$project$Styles$modalCanvas = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$display($rtfeldman$elm_css$Css$block),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      )
    ]
  );
  var $author$project$View$PageViewModal$viewModalViewer = function(viewerStyles) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css(viewerStyles)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalCanvas),
                $rtfeldman$elm_css$Html$Styled$Attributes$id("filter-viewer")
              ]
            ),
            _List_Nil
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$viewModalBody = F2(
    function(modalStyles, model) {
      var currentPage = A2(
        $elm$core$Maybe$andThen,
        function(index) {
          return A2($author$project$Model$getPageAt, index, model);
        },
        model.V
      );
      var hasChoices = A2(
        $elm$core$Maybe$withDefault,
        false,
        A2(
          $elm$core$Maybe$map,
          function(page) {
            return $elm$core$List$length(page.ew) > 1;
          },
          currentPage
        )
      );
      var viewerStyles = hasChoices ? modalStyles.bP : _Utils_ap(modalStyles.bP, $author$project$Styles$modalViewerOuterLeft);
      var bodyStyles = hasChoices && model.cu ? modalStyles.bp : hasChoices ? _Utils_ap(modalStyles.bp, $author$project$Styles$modalBodyWithChoicesNoSidebar) : model.cu ? modalStyles.d0 : _Utils_ap(modalStyles.d0, $author$project$Styles$modalBodyNoSidebar);
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css(bodyStyles)
          ]
        ),
        (function() {
          var _v0 = _Utils_Tuple3(hasChoices, currentPage, model.cu);
          if (!_v0.c) {
            if (_v0.a && !_v0.b.$) {
              var page = _v0.b.a;
              return _List_fromArray(
                [
                  A2($author$project$View$PageViewModal$viewImageChoicesSidebar, page.ew, model.ao),
                  $author$project$View$PageViewModal$viewModalViewer(viewerStyles)
                ]
              );
            } else {
              return _List_fromArray(
                [
                  $author$project$View$PageViewModal$viewModalViewer(viewerStyles)
                ]
              );
            }
          } else {
            if (_v0.a && !_v0.b.$) {
              var page = _v0.b.a;
              return _List_fromArray(
                [
                  A2($author$project$View$PageViewModal$viewImageChoicesSidebar, page.ew, model.ao),
                  $author$project$View$PageViewModal$viewModalViewer(viewerStyles),
                  $author$project$View$PageViewModal$viewModalSidebar(model)
                ]
              );
            } else {
              return _List_fromArray(
                [
                  $author$project$View$PageViewModal$viewModalViewer(viewerStyles),
                  $author$project$View$PageViewModal$viewModalSidebar(model)
                ]
              );
            }
          }
        })()
      );
    }
  );
  var $author$project$Msg$UserClickedClosePageView = { $: 18 };
  var $author$project$Msg$UserClickedPageViewNext = { $: 25 };
  var $author$project$Msg$UserClickedPageViewPrev = { $: 24 };
  var $author$project$Msg$UserClickedSaveFilteredImage = { $: 19 };
  var $author$project$Msg$UserToggledPageViewFullscreen = { $: 20 };
  var $author$project$Msg$UserToggledPageViewSidebar = { $: 21 };
  var $author$project$View$PageViewModal$currentPageLabelFor = function(model) {
    return A2(
      $elm$core$Maybe$withDefault,
      "",
      A2(
        $elm$core$Maybe$map,
        function($) {
          return $.f8;
        },
        A2(
          $elm$core$Maybe$andThen,
          function(index) {
            return A2($author$project$Model$getPageAt, index, model);
          },
          model.V
        )
      )
    );
  };
  var $author$project$View$Icons$downloadSelection = A2(
    $author$project$View$Icons$icon,
    "0 0 448 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M114.2 320L224 430 333.8 320H280c-13.3 0-24-10.7-24-24V176H192V296c0 13.3-10.7 24-24 24H114.2zM224 480c-11.5 0-22.5-4.6-30.6-12.7L77.6 351.2C68.9 342.5 64 330.7 64 318.4c0-25.6 20.8-46.4 46.4-46.4H144V176c0-26.5 21.5-48 48-48h64c26.5 0 48 21.5 48 48v96h33.6c25.6 0 46.4 20.8 46.4 46.4c0 12.3-4.9 24.1-13.6 32.8L254.6 467.3c-8.1 8.1-19.1 12.7-30.6 12.7zM32 96a32 32 0 1 1 0-64 32 32 0 1 1 0 64zm96 0a32 32 0 1 1 0-64 32 32 0 1 1 0 64zm64-32a32 32 0 1 1 64 0 32 32 0 1 1 -64 0zM320 96a32 32 0 1 1 0-64 32 32 0 1 1 0 64zm64-32a32 32 0 1 1 64 0 32 32 0 1 1 -64 0z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$fromFullscreen = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M7 7C-2.3 16.4-2.3 31.6 7 41l80 80L41.4 166.6c-6 6-9.4 14.1-9.4 22.6V192c0 17.7 14.3 32 32 32H192c17.7 0 32-14.3 32-32V64c0-17.7-14.3-32-32-32h-2.7c-8.5 0-16.6 3.4-22.6 9.4L121 87 41 7C31.6-2.3 16.4-2.3 7 7zM505 41c9.4-9.4 9.4-24.6 0-33.9s-24.6-9.4-33.9 0L391 87 345.4 41.4c-6-6-14.1-9.4-22.6-9.4H320c-17.7 0-32 14.3-32 32V192c0 17.7 14.3 32 32 32H448c17.7 0 32-14.3 32-32v-2.7c0-8.5-3.4-16.6-9.4-22.6L425 121l80-80zM505 471l-80-80 45.7-45.7c6-6 9.4-14.1 9.4-22.6V320c0-17.7-14.3-32-32-32H320c-17.7 0-32 14.3-32 32V448c0 17.7 14.3 32 32 32h2.7c8.5 0 16.6-3.4 22.6-9.4L391 425l80 80c9.4 9.4 24.6 9.4 33.9 0s9.4-24.6 0-33.9zM7 471c-9.4 9.4-9.4 24.6 0 33.9s24.6 9.4 33.9 0l80-80 45.7 45.7c6 6 14.1 9.4 22.6 9.4H192c17.7 0 32-14.3 32-32V320c0-17.7-14.3-32-32-32H64c-17.7 0-32 14.3-32 32v2.7c0 8.5 3.4 16.6 9.4 22.6L87 391 7 471zM412.1 176H336V99.9L412.1 176zM336 412.1V336h76.1L336 412.1zM99.9 176L176 99.9V176H99.9zM176 412.1L99.9 336H176v76.1z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$hideSidebar = A2(
    $author$project$View$Icons$icon,
    "0 0 640 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M24 64c13.3 0 24 10.7 24 24l0 336c0 13.3-10.7 24-24 24s-24-10.7-24-24L0 88C0 74.7 10.7 64 24 64zm217 71c9.4 9.4 9.4 24.6 0 33.9l-63 63 284.1 0-63-63c-9.4-9.4-9.4-24.6 0-33.9s24.6-9.4 33.9 0L537 239c9.4 9.4 9.4 24.6 0 33.9L433 377c-9.4 9.4-24.6 9.4-33.9 0s-9.4-24.6 0-33.9l63-63-284.1 0 63 63c9.4 9.4 9.4 24.6 0 33.9s-24.6 9.4-33.9 0L103 273c-9.4-9.4-9.4-24.6 0-33.9L207 135c9.4-9.4 24.6-9.4 33.9 0zM640 88V424c0 13.3-10.7 24-24 24s-24-10.7-24-24V88c0-13.3 10.7-24 24-24s24 10.7 24 24z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$Model$currentManifest = function(model) {
    var _v0 = model.O;
    switch (_v0.$) {
      case 2:
        var manifest = _v0.a;
        return $elm$core$Maybe$Just(manifest);
      case 3:
        var _v1 = model.aR;
        if (_v1.$ === 2) {
          var manifest = _v1.a;
          return $elm$core$Maybe$Just(manifest);
        } else {
          return $elm$core$Maybe$Nothing;
        }
      default:
        return $elm$core$Maybe$Nothing;
    }
  };
  var $author$project$View$PageViewModal$manifestTitleFor = function(model) {
    return A2(
      $elm$core$Maybe$withDefault,
      "",
      A2(
        $elm$core$Maybe$map,
        function(m) {
          return A2(
            $author$project$IIIF$Language$extractLabelFromLanguageMap,
            8,
            $author$project$IIIF$Manifest$toLabel(m)
          );
        },
        $author$project$Model$currentManifest(model)
      )
    );
  };
  var $author$project$Styles$modalSubtitle = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD)
    ]
  );
  var $author$project$Styles$modalSubtitleMuted = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.bw),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD)
    ]
  );
  var $author$project$Styles$modalTitleStack = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A2($rtfeldman$elm_css$Css$property, "gap", "4px")
    ]
  );
  var $author$project$View$Icons$nextPage = A2(
    $author$project$View$Icons$icon,
    "0 0 24 24",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M8.59 16.59L10 18L16 12L10 6L8.59 7.41L13.17 12L8.59 16.59z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$prevPage = A2(
    $author$project$View$Icons$icon,
    "0 0 24 24",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M15.41 7.41L14 6L8 12L14 18L15.41 16.59L10.83 12L15.41 7.41z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$showSidebar = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M288 80V432H64c-8.8 0-16-7.2-16-16V96c0-8.8 7.2-16 16-16H288zM512 96c0-35.3-28.7-64-64-64H64C28.7 32 0 60.7 0 96V416c0 35.3 28.7 64 64 64H448c35.3 0 64-28.7 64-64V96zm-64 24c0 13.3-10.7 24-24 24H376c-13.3 0-24-10.7-24-24s10.7-24 24-24h48c13.3 0 24 10.7 24 24zm-24 72c13.3 0 24 10.7 24 24s-10.7 24-24 24H376c-13.3 0-24-10.7-24-24s10.7-24 24-24h48zm24 120c0 13.3-10.7 24-24 24H376c-13.3 0-24-10.7-24-24s10.7-24 24-24h48c13.3 0 24 10.7 24 24z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$toFullscreen = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M156.1 80H80v76.1L156.1 80zM32 192V64c0-17.7 14.3-32 32-32H192c17.7 0 32 14.3 32 32v2.7c0 8.5-3.4 16.6-9.4 22.6L169 135l87 87 87-87L297.4 89.4c-6-6-9.4-14.1-9.4-22.6V64c0-17.7 14.3-32 32-32H448c17.7 0 32 14.3 32 32V192c0 17.7-14.3 32-32 32h-2.7c-8.5 0-16.6-3.4-22.6-9.4L377 169l-87 87 87 87 45.7-45.7c6-6 14.1-9.4 22.6-9.4H448c17.7 0 32 14.3 32 32V448c0 17.7-14.3 32-32 32H320c-17.7 0-32-14.3-32-32v-2.7c0-8.5 3.4-16.6 9.4-22.6L343 377l-87-87-87 87 45.7 45.7c6 6 9.4 14.1 9.4 22.6V448c0 17.7-14.3 32-32 32H64c-17.7 0-32-14.3-32-32V320c0-17.7 14.3-32 32-32h2.7c8.5 0 16.6 3.4 22.6 9.4L135 343l87-87-87-87L89.4 214.6c-6 6-14.1 9.4-22.6 9.4H64c-17.7 0-32-14.3-32-32zM355.9 432H432V355.9L355.9 432zM80 355.9V432h76.1L80 355.9zM355.9 80L432 156.1V80H355.9z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$PageViewModal$viewModalHeader = function(model) {
    var pageLabel = $author$project$View$PageViewModal$currentPageLabelFor(model);
    var manifestTitle = $author$project$View$PageViewModal$manifestTitleFor(model);
    var _v0 = model.cu ? _Utils_Tuple2($author$project$View$Icons$hideSidebar, "Hide filters") : _Utils_Tuple2($author$project$View$Icons$showSidebar, "Show filters");
    var sidebarIcon = _v0.a;
    var sidebarLabel = _v0.b;
    var _v1 = (function() {
      var _v2 = model.V;
      if (!_v2.$) {
        var index = _v2.a;
        return _Utils_Tuple2(
          index <= 0,
          _Utils_cmp(
            index,
            $elm$core$List$length(model.dA) - 1
          ) > -1
        );
      } else {
        return _Utils_Tuple2(true, true);
      }
    })();
    var prevDisabled = _v1.a;
    var nextDisabled = _v1.b;
    var _v3 = model.cs ? _Utils_Tuple2($author$project$View$Icons$fromFullscreen, "Exit fullscreen") : _Utils_Tuple2($author$project$View$Icons$toFullscreen, "Fullscreen");
    var fullscreenIcon = _v3.a;
    var fullscreenLabel = _v3.b;
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalHeader)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalTitleStack)
              ]
            ),
            A2(
              $elm$core$List$cons,
              A2(
                $rtfeldman$elm_css$Html$Styled$div,
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalTitle)
                  ]
                ),
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$text("Page View")
                  ]
                )
              ),
              _Utils_ap(
                $elm$core$String$isEmpty(manifestTitle) ? _List_Nil : _List_fromArray(
                  [
                    A2(
                      $rtfeldman$elm_css$Html$Styled$div,
                      _List_fromArray(
                        [
                          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalSubtitle)
                        ]
                      ),
                      _List_fromArray(
                        [
                          $rtfeldman$elm_css$Html$Styled$text(manifestTitle)
                        ]
                      )
                    )
                  ]
                ),
                $elm$core$String$isEmpty(pageLabel) ? _List_Nil : _List_fromArray(
                  [
                    A2(
                      $rtfeldman$elm_css$Html$Styled$div,
                      _List_fromArray(
                        [
                          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalSubtitleMuted)
                        ]
                      ),
                      _List_fromArray(
                        [
                          $rtfeldman$elm_css$Html$Styled$text(pageLabel)
                        ]
                      )
                    )
                  ]
                )
              )
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$modalActions)
              ]
            ),
            _List_fromArray(
              [
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$prevPage,
                    eC: model.b9,
                    f8: "Previous Page",
                    dz: prevDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserClickedPageViewPrev)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$nextPage,
                    eC: model.b9,
                    f8: "Next Page",
                    dz: nextDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserClickedPageViewNext)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$downloadSelection,
                    eC: model.b9,
                    f8: "Save view",
                    dz: $elm$core$Maybe$Just($author$project$Msg$UserClickedSaveFilteredImage)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: sidebarIcon,
                    eC: model.b9,
                    f8: sidebarLabel,
                    dz: $elm$core$Maybe$Just($author$project$Msg$UserToggledPageViewSidebar)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: fullscreenIcon,
                    eC: model.b9,
                    f8: fullscreenLabel,
                    dz: $elm$core$Maybe$Just($author$project$Msg$UserToggledPageViewFullscreen)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$close,
                    eC: model.b9,
                    f8: "Close",
                    dz: $elm$core$Maybe$Just($author$project$Msg$UserClickedClosePageView)
                  }
                )
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$PageViewModal$viewPageViewModal = function(model) {
    return A2(
      $author$project$View$Helpers$viewIf,
      (function() {
        var modalStyles = $author$project$View$PageViewModal$modalStylesFor(model.cs);
        return A2(
          $rtfeldman$elm_css$Html$Styled$div,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Html$Styled$Attributes$css(modalStyles.cr)
            ]
          ),
          _List_fromArray(
            [
              A2(
                $rtfeldman$elm_css$Html$Styled$div,
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$Attributes$css(modalStyles.ck)
                  ]
                ),
                _List_fromArray(
                  [
                    $author$project$View$PageViewModal$viewModalHeader(model),
                    A2($author$project$View$PageViewModal$viewModalBody, modalStyles, model)
                  ]
                )
              )
            ]
          )
        );
      })(),
      model.ct
    );
  };
  var $author$project$Styles$requiredStatement = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.bw),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$lineHeight(
        $rtfeldman$elm_css$Css$num(1.4)
      ),
      $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$right),
      A2($rtfeldman$elm_css$Css$property, "max-width", "20vw")
    ]
  );
  var $author$project$IIIF$Manifest$toRequiredStatement = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.e4;
    }
  );
  var $author$project$View$viewRequiredStatement = function(model) {
    return A2(
      $author$project$View$Helpers$viewMaybe,
      function(manifest) {
        return A2(
          $author$project$View$Helpers$viewMaybe,
          function(statement) {
            var valueText = A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 8, statement.g8);
            return A2(
              $author$project$View$Helpers$viewIf,
              A2(
                $rtfeldman$elm_css$Html$Styled$div,
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$requiredStatement)
                  ]
                ),
                $author$project$View$HtmlRenderer$renderHtml(valueText)
              ),
              !$elm$core$String$isEmpty(valueText)
            );
          },
          $author$project$IIIF$Manifest$toRequiredStatement(manifest)
        );
      },
      $author$project$View$currentManifest(model)
    );
  };
  var $author$project$Msg$UserToggledContents = { $: 16 };
  var $author$project$Msg$UserToggledMetadata = { $: 28 };
  var $author$project$Msg$UserToggledThumbnails = { $: 33 };
  var $author$project$View$Sidebar$isSidebarVisible = function(state) {
    return !!state;
  };
  var $author$project$Styles$sidebarPanel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$px(320)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$vh(70)
      ),
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.au
      ),
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.bC),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$hidden)
    ]
  );
  var $author$project$Styles$sidebarPanelHidden = $author$project$Styles$panelHidden;
  var $author$project$Styles$sidebarTabs = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.aq
      ),
      A4(
        $rtfeldman$elm_css$Css$borderRadius4,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(6),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq)
    ]
  );
  var $author$project$Styles$styleIf = F3(
    function(condition, additional, base) {
      return condition ? _Utils_ap(base, additional) : base;
    }
  );
  var $author$project$Styles$contentsPanel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$auto),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(12)
      )
    ]
  );
  var $author$project$Styles$contentsTitle = _Utils_ap(
    $author$project$Styles$sectionTitle,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Css$marginBottom(
          $rtfeldman$elm_css$Css$px(10)
        )
      ]
    )
  );
  var $author$project$View$Sidebar$viewContentsEmptyBody = A2(
    $rtfeldman$elm_css$Html$Styled$div,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsEmpty)
      ]
    ),
    _List_fromArray(
      [
        $rtfeldman$elm_css$Html$Styled$text("No contents available.")
      ]
    )
  );
  var $author$project$Styles$contentsList = $author$project$Styles$listReset;
  var $author$project$Msg$UserClickedRange = F2(
    function(a, b) {
      return { $: 27, a, b };
    }
  );
  var $author$project$Styles$contentsButton = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($rtfeldman$elm_css$Css$transparent),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$solid,
        $rtfeldman$elm_css$Css$transparent
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$left),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      A2(
        $rtfeldman$elm_css$Css$pseudoClass,
        "hover",
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$color($author$project$Theme$theme.bi)
          ]
        )
      )
    ]
  );
  var $author$project$Styles$contentsItem = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(6)
      )
    ]
  );
  var $author$project$Styles$contentsListNested = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "list-style", "none"),
      $rtfeldman$elm_css$Css$paddingLeft(
        $rtfeldman$elm_css$Css$px(16)
      ),
      $rtfeldman$elm_css$Css$marginTop(
        $rtfeldman$elm_css$Css$px(6)
      )
    ]
  );
  var $author$project$Styles$contentsMeta = _List_fromArray(
    [
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.au
      ),
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(8)
      ),
      $rtfeldman$elm_css$Css$marginTop(
        $rtfeldman$elm_css$Css$px(6)
      )
    ]
  );
  var $author$project$View$Sidebar$metadataEntry = function(entry) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataItem)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataLabel)
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(
                  A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, entry.f8)
                )
              ]
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataValue)
              ]
            ),
            $author$project$View$HtmlRenderer$renderHtml(
              A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, entry.g8)
            )
          )
        ]
      )
    );
  };
  var $author$project$View$Sidebar$viewRangeMetadata = function(metadata) {
    return $elm$core$List$isEmpty(metadata) ? _List_Nil : _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Html$Styled$div,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsMeta)
            ]
          ),
          A2($elm$core$List$map, $author$project$View$Sidebar$metadataEntry, metadata)
        )
      ]
    );
  };
  var $author$project$View$Sidebar$viewRangeItems = F3(
    function(model, rangeIndexMap, items) {
      var rendered = A2(
        $elm$core$List$filterMap,
        function(item) {
          if (!item.$) {
            return $elm$core$Maybe$Nothing;
          } else {
            var range = item.a;
            return $elm$core$Maybe$Just(
              A3($author$project$View$Sidebar$viewRangeNode, model, rangeIndexMap, range)
            );
          }
        },
        items
      );
      return $elm$core$List$isEmpty(rendered) ? _List_Nil : _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$ul,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsListNested)
              ]
            ),
            rendered
          )
        ]
      );
    }
  );
  var $author$project$View$Sidebar$viewRangeNode = F3(
    function(model, rangeIndexMap, range) {
      var metadataBlock = _Utils_eq(
        model.fa,
        $elm$core$Maybe$Just(range.f2)
      ) ? $author$project$View$Sidebar$viewRangeMetadata(range.ds) : _List_Nil;
      var maybeIndex = A2(
        $elm$core$Maybe$withDefault,
        $elm$core$Maybe$Nothing,
        A2($elm$core$Dict$get, range.f2, rangeIndexMap)
      );
      var labelText = A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, range.f8);
      var labelNode = (function() {
        if (!maybeIndex.$) {
          var index = maybeIndex.a;
          return A2(
            $rtfeldman$elm_css$Html$Styled$button,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsButton),
                $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                $rtfeldman$elm_css$Html$Styled$Events$onClick(
                  A2(
                    $author$project$Msg$UserClickedRange,
                    range.f2,
                    $elm$core$Maybe$Just(index)
                  )
                )
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(
                  $elm$core$String$isEmpty(labelText) ? "[Untitled range]" : labelText
                )
              ]
            )
          );
        } else {
          return A2(
            $rtfeldman$elm_css$Html$Styled$button,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsButton),
                $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                $rtfeldman$elm_css$Html$Styled$Events$onClick(
                  A2($author$project$Msg$UserClickedRange, range.f2, $elm$core$Maybe$Nothing)
                )
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(
                  $elm$core$String$isEmpty(labelText) ? "[Untitled range]" : labelText
                )
              ]
            )
          );
        }
      })();
      var children = A3($author$project$View$Sidebar$viewRangeItems, model, rangeIndexMap, range.eE);
      return A2(
        $rtfeldman$elm_css$Html$Styled$li,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsItem)
          ]
        ),
        A2(
          $elm$core$List$cons,
          labelNode,
          _Utils_ap(metadataBlock, children)
        )
      );
    }
  );
  var $author$project$View$Sidebar$viewRangeList = F3(
    function(model, rangeIndexMap, ranges) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$ul,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsList)
          ]
        ),
        A2(
          $elm$core$List$map,
          A2($author$project$View$Sidebar$viewRangeNode, model, rangeIndexMap),
          ranges
        )
      );
    }
  );
  var $author$project$View$Sidebar$viewContentsIndexBody = F2(
    function(model, manifest) {
      var _v0 = $author$project$IIIF$Manifest$toRanges(manifest);
      if (!_v0.$) {
        var list = _v0.a;
        return $elm$core$List$isEmpty(list) ? $author$project$View$Sidebar$viewContentsEmptyBody : A3($author$project$View$Sidebar$viewRangeList, model, model.e_, list);
      } else {
        return $author$project$View$Sidebar$viewContentsEmptyBody;
      }
    }
  );
  var $author$project$Msg$UserSelectedContentsIndex = { $: 29 };
  var $author$project$Msg$UserSelectedContentsPages = { $: 30 };
  var $author$project$Styles$contentsViewButton = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aq),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(1),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.X
      ),
      $rtfeldman$elm_css$Css$borderRadius(
        $rtfeldman$elm_css$Css$px(6)
      ),
      A2(
        $rtfeldman$elm_css$Css$padding2,
        $rtfeldman$elm_css$Css$px(4),
        $rtfeldman$elm_css$Css$px(10)
      ),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.aJ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer)
    ]
  );
  var $author$project$Styles$contentsViewButtonActive = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aa),
      $rtfeldman$elm_css$Css$borderColor($author$project$Theme$theme.bi),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aD)
    ]
  );
  var $author$project$Styles$contentsViewTabs = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      A2($rtfeldman$elm_css$Css$property, "gap", "8px"),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(12)
      )
    ]
  );
  var $author$project$View$Sidebar$viewContentsToggle = F2(
    function(viewMode, contentsView) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsViewTabs)
          ]
        ),
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$button,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(
                    A3($author$project$Styles$styleIf, !contentsView, $author$project$Styles$contentsViewButtonActive, $author$project$Styles$contentsViewButton)
                  ),
                  $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                  $rtfeldman$elm_css$Html$Styled$Events$onClick($author$project$Msg$UserSelectedContentsIndex)
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text("Index")
                ]
              )
            ),
            A2(
              $rtfeldman$elm_css$Html$Styled$button,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(
                    A3($author$project$Styles$styleIf, contentsView === 1, $author$project$Styles$contentsViewButtonActive, $author$project$Styles$contentsViewButton)
                  ),
                  $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                  $rtfeldman$elm_css$Html$Styled$Events$onClick($author$project$Msg$UserSelectedContentsPages)
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text(
                    (function() {
                      if (!viewMode) {
                        return "On this page";
                      } else {
                        return "On these pages";
                      }
                    })()
                  )
                ]
              )
            )
          ]
        )
      );
    }
  );
  var $author$project$View$Sidebar$currentCanvasId = F2(
    function(model, manifest) {
      return A2(
        $elm$core$Maybe$map,
        function($) {
          return $.f2;
        },
        A2(
          $elm$core$Maybe$andThen,
          function(index) {
            return $elm$core$List$head(
              A2(
                $elm$core$List$drop,
                index,
                $author$project$IIIF$Manifest$toCanvases(manifest)
              )
            );
          },
          model.V
        )
      );
    }
  );
  var $author$project$View$Sidebar$rangeContainsCanvas = F2(
    function(canvasId, range) {
      return A2(
        $elm$core$List$any,
        $author$project$View$Sidebar$rangeItemContainsCanvas(canvasId),
        range.eE
      );
    }
  );
  var $author$project$View$Sidebar$rangeItemContainsCanvas = F2(
    function(canvasId, item) {
      if (!item.$) {
        var idValue = item.a;
        return _Utils_eq(idValue, canvasId);
      } else {
        var range = item.a;
        return A2($author$project$View$Sidebar$rangeContainsCanvas, canvasId, range);
      }
    }
  );
  var $author$project$View$Sidebar$rangesForCanvasInRange = F2(
    function(canvasId, range) {
      var nested = A2(
        $elm$core$List$concatMap,
        function(item) {
          if (!item.$) {
            return _List_Nil;
          } else {
            var child = item.a;
            return A2($author$project$View$Sidebar$rangesForCanvasInRange, canvasId, child);
          }
        },
        range.eE
      );
      return A2($author$project$View$Sidebar$rangeContainsCanvas, canvasId, range) ? A2($elm$core$List$cons, range, nested) : nested;
    }
  );
  var $author$project$View$Sidebar$rangesForCanvas = F2(
    function(canvasId, ranges) {
      return A2(
        $elm$core$List$concatMap,
        $author$project$View$Sidebar$rangesForCanvasInRange(canvasId),
        ranges
      );
    }
  );
  var $author$project$View$Sidebar$viewOnThisPageEmptyBody = A2(
    $rtfeldman$elm_css$Html$Styled$div,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsEmpty)
      ]
    ),
    _List_fromArray(
      [
        $rtfeldman$elm_css$Html$Styled$text("No ranges for this page.")
      ]
    )
  );
  var $author$project$View$Sidebar$rangeCanvasIds = function(items) {
    var step = F2(
      function(pending, acc) {
        step:
          while (true) {
            if (!pending.b) {
              return $elm$core$List$reverse(acc);
            } else {
              if (!pending.a.b) {
                var restStacks = pending.b;
                var $temp$pending = restStacks, $temp$acc = acc;
                pending = $temp$pending;
                acc = $temp$acc;
                continue step;
              } else {
                var _v1 = pending.a;
                var item = _v1.a;
                var rest = _v1.b;
                var restStacks = pending.b;
                if (!item.$) {
                  var idValue = item.a;
                  var $temp$pending = A2($elm$core$List$cons, rest, restStacks), $temp$acc = A2($elm$core$List$cons, idValue, acc);
                  pending = $temp$pending;
                  acc = $temp$acc;
                  continue step;
                } else {
                  var range = item.a;
                  var $temp$pending = A2(
                    $elm$core$List$cons,
                    range.eE,
                    A2($elm$core$List$cons, rest, restStacks)
                  ), $temp$acc = acc;
                  pending = $temp$pending;
                  acc = $temp$acc;
                  continue step;
                }
              }
            }
          }
      }
    );
    return A2(
      step,
      _List_fromArray(
        [items]
      ),
      _List_Nil
    );
  };
  var $author$project$View$Sidebar$rangeCanvasLabels = F2(
    function(canvasLabelMap, range) {
      return A2(
        $elm$core$List$filterMap,
        function(idValue) {
          return A2($elm$core$Dict$get, idValue, canvasLabelMap);
        },
        $author$project$View$Sidebar$rangeCanvasIds(range.eE)
      );
    }
  );
  var $author$project$View$Sidebar$viewOtpRangeItem = F3(
    function(model, canvasLabelMap, range) {
      var metadataBlock = $author$project$View$Sidebar$viewRangeMetadata(range.ds);
      var maybeIndex = A2(
        $elm$core$Maybe$withDefault,
        $elm$core$Maybe$Nothing,
        A2($elm$core$Dict$get, range.f2, model.e_)
      );
      var labelText = A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 0, range.f8);
      var canvasLabels = A2($author$project$View$Sidebar$rangeCanvasLabels, canvasLabelMap, range);
      var firstLabel = $elm$core$List$head(canvasLabels);
      var lastLabel = $elm$core$List$head(
        $elm$core$List$reverse(canvasLabels)
      );
      var rangePrefix = (function() {
        var _v1 = _Utils_Tuple2(firstLabel, lastLabel);
        if (!_v1.a.$) {
          if (!_v1.b.$) {
            var first = _v1.a.a;
            var last = _v1.b.a;
            return _Utils_eq(first, last) ? "[" + (first + "] ") : "[" + (first + ("-" + (last + "] ")));
          } else {
            var first = _v1.a.a;
            var _v2 = _v1.b;
            return "[" + (first + "] ");
          }
        } else {
          if (!_v1.b.$) {
            var _v3 = _v1.a;
            var last = _v1.b.a;
            return "[" + (last + "] ");
          } else {
            return "";
          }
        }
      })();
      var labelNode = (function() {
        if (!maybeIndex.$) {
          var index = maybeIndex.a;
          return A2(
            $rtfeldman$elm_css$Html$Styled$button,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsButton),
                $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                $rtfeldman$elm_css$Html$Styled$Events$onClick(
                  A2(
                    $author$project$Msg$UserClickedRange,
                    range.f2,
                    $elm$core$Maybe$Just(index)
                  )
                )
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(
                  $elm$core$String$isEmpty(labelText) ? rangePrefix + "[Untitled range]" : _Utils_ap(rangePrefix, labelText)
                )
              ]
            )
          );
        } else {
          return A2(
            $rtfeldman$elm_css$Html$Styled$button,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsButton),
                $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
                $rtfeldman$elm_css$Html$Styled$Events$onClick(
                  A2($author$project$Msg$UserClickedRange, range.f2, $elm$core$Maybe$Nothing)
                )
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(
                  $elm$core$String$isEmpty(labelText) ? rangePrefix + "[Untitled range]" : _Utils_ap(rangePrefix, labelText)
                )
              ]
            )
          );
        }
      })();
      return A2(
        $rtfeldman$elm_css$Html$Styled$li,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsItem)
          ]
        ),
        A2($elm$core$List$cons, labelNode, metadataBlock)
      );
    }
  );
  var $author$project$View$Sidebar$viewOnThisPageBody = F2(
    function(model, manifest) {
      var _v0 = A2($author$project$View$Sidebar$currentCanvasId, model, manifest);
      if (!_v0.$) {
        var canvasId = _v0.a;
        var _v1 = $author$project$IIIF$Manifest$toRanges(manifest);
        if (!_v1.$) {
          var list = _v1.a;
          var matches = A2($author$project$View$Sidebar$rangesForCanvas, canvasId, list);
          if ($elm$core$List$isEmpty(matches)) {
            return $author$project$View$Sidebar$viewOnThisPageEmptyBody;
          } else {
            var canvasLabelMap = $elm$core$Dict$fromList(
              A2(
                $elm$core$List$map,
                function(canvas) {
                  return _Utils_Tuple2(
                    canvas.f2,
                    $author$project$IIIF$Manifest$canvasLabel(canvas)
                  );
                },
                $author$project$IIIF$Manifest$toCanvases(manifest)
              )
            );
            return A2(
              $rtfeldman$elm_css$Html$Styled$ul,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsList)
                ]
              ),
              A2(
                $elm$core$List$map,
                A2($author$project$View$Sidebar$viewOtpRangeItem, model, canvasLabelMap),
                matches
              )
            );
          }
        } else {
          return $author$project$View$Sidebar$viewOnThisPageEmptyBody;
        }
      } else {
        return $author$project$View$Sidebar$viewOnThisPageEmptyBody;
      }
    }
  );
  var $author$project$View$Sidebar$viewContentsContent = function(model) {
    var maybeManifest = $author$project$Model$currentManifest(model);
    var body = (function() {
      var _v0 = _Utils_Tuple2(model.dc, maybeManifest);
      if (!_v0.a) {
        if (!_v0.b.$) {
          var _v1 = _v0.a;
          var manifest = _v0.b.a;
          return A2($author$project$View$Sidebar$viewContentsIndexBody, model, manifest);
        } else {
          var _v2 = _v0.a;
          var _v3 = _v0.b;
          return $author$project$View$Sidebar$viewContentsEmptyBody;
        }
      } else {
        if (!_v0.b.$) {
          var _v4 = _v0.a;
          var manifest = _v0.b.a;
          return A2($author$project$View$Sidebar$viewOnThisPageBody, model, manifest);
        } else {
          var _v5 = _v0.a;
          var _v6 = _v0.b;
          return $author$project$View$Sidebar$viewOnThisPageEmptyBody;
        }
      }
    })();
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsPanel)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$contentsTitle)
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text("Contents")
              ]
            )
          ),
          A2($author$project$View$Sidebar$viewContentsToggle, model.bN, model.dc),
          body
        ]
      )
    );
  };
  var $author$project$View$Sidebar$homepageLinkBlock = function(page) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_Nil,
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$a,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$href(page.f2),
                $rtfeldman$elm_css$Html$Styled$Attributes$target("_blank"),
                $rtfeldman$elm_css$Html$Styled$Attributes$rel("noopener noreferrer")
              ]
            ),
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$text(
                  A2($author$project$IIIF$Language$extractLabelFromLanguageMap, 8, page.f8)
                )
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$Sidebar$homepageEntries = function(manifest) {
    var _v0 = $author$project$IIIF$Manifest$toHomepage(manifest);
    if (!_v0.$) {
      var links = _v0.a;
      return $elm$core$List$isEmpty(links) ? _List_Nil : _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataItem)
              ]
            ),
            _List_fromArray(
              [
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataLabel)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text("Homepage")
                    ]
                  )
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataValue)
                    ]
                  ),
                  A2($elm$core$List$map, $author$project$View$Sidebar$homepageLinkBlock, links)
                )
              ]
            )
          )
        ]
      );
    } else {
      return _List_Nil;
    }
  };
  var $author$project$IIIF$Manifest$toMetadata = $author$project$IIIF$Manifest$withManifest(
    function($) {
      return $.ds;
    }
  );
  var $author$project$View$Sidebar$metadataEntries = function(manifest) {
    return A2(
      $elm$core$List$map,
      $author$project$View$Sidebar$metadataEntry,
      $author$project$IIIF$Manifest$toMetadata(manifest)
    );
  };
  var $author$project$Styles$metadataPanel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$padding(
        $rtfeldman$elm_css$Css$px(12)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$overflow($rtfeldman$elm_css$Css$auto)
    ]
  );
  var $author$project$View$Sidebar$viewMetadataContent = function(model) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataPanel)
        ]
      ),
      (function() {
        var _v0 = $author$project$Model$currentManifest(model);
        if (!_v0.$) {
          var manifest = _v0.a;
          return _List_fromArray(
            [
              A2(
                $rtfeldman$elm_css$Html$Styled$div,
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataBody)
                  ]
                ),
                _Utils_ap(
                  $author$project$View$Sidebar$metadataEntries(manifest),
                  $author$project$View$Sidebar$homepageEntries(manifest)
                )
              )
            ]
          );
        } else {
          return _List_fromArray(
            [
              A2(
                $rtfeldman$elm_css$Html$Styled$div,
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$metadataBody)
                  ]
                ),
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Html$Styled$text("No metadata available.")
                  ]
                )
              )
            ]
          );
        }
      })()
    );
  };
  var $author$project$Styles$sidebarPaneHidden = _List_fromArray(
    [
      A2($rtfeldman$elm_css$Css$property, "opacity", "0"),
      A2($rtfeldman$elm_css$Css$property, "pointer-events", "none"),
      A2($rtfeldman$elm_css$Css$property, "visibility", "hidden")
    ]
  );
  var $author$project$View$Sidebar$viewSidebarPane = F3(
    function(current, target, content) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css(
              A3(
                $author$project$Styles$styleIf,
                !_Utils_eq(current, target),
                $author$project$Styles$sidebarPaneHidden,
                $author$project$Styles$sidebarPane
              )
            )
          ]
        ),
        _List_fromArray(
          [content]
        )
      );
    }
  );
  var $author$project$Styles$sidebarTabButton = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$flex(
        $rtfeldman$elm_css$Css$num(1)
      ),
      $rtfeldman$elm_css$Css$backgroundColor($rtfeldman$elm_css$Css$transparent),
      A3(
        $rtfeldman$elm_css$Css$border3,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$solid,
        $rtfeldman$elm_css$Css$transparent
      ),
      A2(
        $rtfeldman$elm_css$Css$padding2,
        $rtfeldman$elm_css$Css$px(10),
        $rtfeldman$elm_css$Css$px(12)
      ),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.bw),
      $rtfeldman$elm_css$Css$textTransform($rtfeldman$elm_css$Css$uppercase),
      $rtfeldman$elm_css$Css$cursor($rtfeldman$elm_css$Css$pointer),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B)
    ]
  );
  var $author$project$Styles$sidebarTabButtonActive = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.aa),
      $rtfeldman$elm_css$Css$fontWeight(
        $rtfeldman$elm_css$Css$int(600)
      )
    ]
  );
  var $author$project$View$Sidebar$viewSidebarTab = F4(
    function(current, target, label, msg) {
      return A2(
        $rtfeldman$elm_css$Html$Styled$button,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css(
              A3(
                $author$project$Styles$styleIf,
                _Utils_eq(current, target),
                $author$project$Styles$sidebarTabButtonActive,
                $author$project$Styles$sidebarTabButton
              )
            ),
            $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
            $rtfeldman$elm_css$Html$Styled$Events$onClick(msg)
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$text(label)
          ]
        )
      );
    }
  );
  var $rtfeldman$elm_css$Css$overflowX = $rtfeldman$elm_css$Css$prop1("overflow-x");
  var $author$project$Styles$thumbs = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      ),
      $rtfeldman$elm_css$Css$overflowY($rtfeldman$elm_css$Css$auto),
      $rtfeldman$elm_css$Css$display($rtfeldman$elm_css$Css$block),
      A2($rtfeldman$elm_css$Css$property, "display", "grid"),
      A2($rtfeldman$elm_css$Css$property, "grid-template-columns", "repeat(3, minmax(0, 1fr))"),
      A2($rtfeldman$elm_css$Css$property, "align-content", "start"),
      A2($rtfeldman$elm_css$Css$property, "gap", "10px"),
      A2($rtfeldman$elm_css$Css$property, "scroll-behavior", "smooth"),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at),
      A2(
        $rtfeldman$elm_css$Css$padding2,
        $rtfeldman$elm_css$Css$px(12),
        $rtfeldman$elm_css$Css$px(12)
      ),
      A2(
        $rtfeldman$elm_css$Css$Media$withMedia,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$Media$all(
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Css$Media$maxWidth(
                    $rtfeldman$elm_css$Css$px(720)
                  )
                ]
              )
            )
          ]
        ),
        _List_fromArray(
          [
            $rtfeldman$elm_css$Css$width(
              $rtfeldman$elm_css$Css$pct(100)
            ),
            $rtfeldman$elm_css$Css$height($rtfeldman$elm_css$Css$auto),
            A2($rtfeldman$elm_css$Css$property, "grid-template-columns", "repeat(3, minmax(0, 1fr))"),
            $rtfeldman$elm_css$Css$overflowX($rtfeldman$elm_css$Css$auto),
            $rtfeldman$elm_css$Css$overflowY($rtfeldman$elm_css$Css$hidden)
          ]
        )
      )
    ]
  );
  var $author$project$Styles$thumbsFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$height(
        $rtfeldman$elm_css$Css$pct(100)
      )
    ]
  );
  var $author$project$Msg$UserClickedThumbnail = function(a) {
    return { $: 14, a };
  };
  var $rtfeldman$elm_css$Html$Styled$Attributes$attribute = $rtfeldman$elm_css$VirtualDom$Styled$attribute;
  var $author$project$Model$pageViewStartIndex = F3(
    function(viewMode, shiftByOne, index) {
      if (!viewMode) {
        return index;
      } else {
        return shiftByOne ? !index ? 0 : A2($elm$core$Basics$modBy, 2, index) === 1 ? index : index - 1 : index - A2($elm$core$Basics$modBy, 2, index);
      }
    }
  );
  var $author$project$View$Sidebar$isThumbnailActive = F4(
    function(viewMode, shiftByOne, selectedIndex, index) {
      if (!selectedIndex.$) {
        var selected = selectedIndex.a;
        if (!viewMode) {
          return _Utils_eq(selected, index);
        } else {
          if (shiftByOne && !selected) {
            return !index;
          } else {
            var startIndex = A3($author$project$Model$pageViewStartIndex, 1, shiftByOne, selected);
            return _Utils_eq(index, startIndex) || _Utils_eq(index, startIndex + 1);
          }
        }
      } else {
        return false;
      }
    }
  );
  var $author$project$Styles$thumbsImage = $author$project$Styles$imageThumb;
  var $author$project$Styles$thumbsItem = _Utils_ap(
    $author$project$Styles$darkListItemBase,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Css$displayFlex,
        $rtfeldman$elm_css$Css$flexDirection($rtfeldman$elm_css$Css$column),
        $rtfeldman$elm_css$Css$justifyContent($rtfeldman$elm_css$Css$flexStart),
        A2($rtfeldman$elm_css$Css$property, "align-items", "stretch"),
        A3(
          $rtfeldman$elm_css$Css$border3,
          $rtfeldman$elm_css$Css$px(1),
          $rtfeldman$elm_css$Css$solid,
          $author$project$Theme$theme.au
        ),
        $rtfeldman$elm_css$Css$textAlign($rtfeldman$elm_css$Css$left),
        A2($rtfeldman$elm_css$Css$property, "max-width", "none"),
        A2(
          $rtfeldman$elm_css$Css$Media$withMedia,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Css$Media$all(
                _List_fromArray(
                  [
                    $rtfeldman$elm_css$Css$Media$maxWidth(
                      $rtfeldman$elm_css$Css$px(720)
                    )
                  ]
                )
              )
            ]
          ),
          _List_fromArray(
            [
              A2($rtfeldman$elm_css$Css$property, "min-width", "120px")
            ]
          )
        )
      ]
    )
  );
  var $author$project$Styles$thumbsItemActive = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$borderColor($author$project$Theme$theme.cZ),
      A4(
        $rtfeldman$elm_css$Css$boxShadow4,
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0),
        $rtfeldman$elm_css$Css$px(0),
        $author$project$Theme$theme.gT
      ),
      $rtfeldman$elm_css$Css$backgroundColor($author$project$Theme$theme.at),
      A3(
        $rtfeldman$elm_css$Css$outline3,
        $rtfeldman$elm_css$Css$px(2),
        $rtfeldman$elm_css$Css$solid,
        $author$project$Theme$theme.cZ
      ),
      A2($rtfeldman$elm_css$Css$property, "outline-offset", "2px")
    ]
  );
  var $author$project$Styles$thumbsLabel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$marginTop(
        $rtfeldman$elm_css$Css$px(6)
      ),
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.aJ),
      $rtfeldman$elm_css$Css$lineHeight(
        $rtfeldman$elm_css$Css$num(1.3)
      ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.g0)
    ]
  );
  var $author$project$Styles$thumbsLabelActive = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aa)
    ]
  );
  var $author$project$View$Sidebar$viewThumbnail = F4(
    function(viewMode, shiftByOne, selectedIndex, _v0) {
      var index = _v0.a;
      var page = _v0.b;
      var thumbUrl = A2(
        $elm$core$Maybe$withDefault,
        "",
        A2(
          $elm$core$Maybe$map,
          function($) {
            return $.fm;
          },
          $author$project$Model$primaryImage(page)
        )
      );
      var isActive = A4($author$project$View$Sidebar$isThumbnailActive, viewMode, shiftByOne, selectedIndex, index);
      var hasChoices = $elm$core$List$length(page.ew) > 1;
      var attrs = _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css(
            A3($author$project$Styles$styleIf, isActive, $author$project$Styles$thumbsItemActive, $author$project$Styles$thumbsItem)
          ),
          $rtfeldman$elm_css$Html$Styled$Attributes$type_("button"),
          $rtfeldman$elm_css$Html$Styled$Attributes$id(
            "thumb-" + $elm$core$String$fromInt(index)
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$Attributes$attribute,
            "data-thumb-index",
            $elm$core$String$fromInt(index)
          ),
          $rtfeldman$elm_css$Html$Styled$Events$onClick(
            $author$project$Msg$UserClickedThumbnail(index)
          )
        ]
      );
      return A2(
        $rtfeldman$elm_css$Html$Styled$button,
        attrs,
        _List_fromArray(
          [
            A2(
              $rtfeldman$elm_css$Html$Styled$img,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$thumbsImage),
                  $rtfeldman$elm_css$Html$Styled$Attributes$src(thumbUrl),
                  $rtfeldman$elm_css$Html$Styled$Attributes$alt(
                    "Page " + $elm$core$String$fromInt(index + 1)
                  )
                ]
              ),
              _List_Nil
            ),
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(
                    A3($author$project$Styles$styleIf, isActive, $author$project$Styles$thumbsLabelActive, $author$project$Styles$thumbsLabel)
                  )
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text(
                    hasChoices ? page.f8 + " *" : page.f8
                  )
                ]
              )
            )
          ]
        )
      );
    }
  );
  var $author$project$View$Sidebar$viewThumbnails = F2(
    function(_v0, pages) {
      var fullscreen = _v0.b9;
      var selectedIndex = _v0.V;
      var shiftByOne = _v0.bG;
      var thumbsInstantScroll = _v0.aE;
      var viewMode = _v0.bN;
      var viewingDirection = _v0.fu;
      return A2(
        $rtfeldman$elm_css$Html$Styled$div,
        _List_fromArray(
          [
            $rtfeldman$elm_css$Html$Styled$Attributes$css(
              A3($author$project$Styles$styleIf, fullscreen, $author$project$Styles$thumbsFullscreen, $author$project$Styles$thumbs)
            ),
            $rtfeldman$elm_css$Html$Styled$Attributes$id("thumbs"),
            A2(
              $rtfeldman$elm_css$Html$Styled$Attributes$style,
              "scroll-behavior",
              thumbsInstantScroll ? "auto" : "smooth"
            ),
            A2(
              $rtfeldman$elm_css$Html$Styled$Attributes$style,
              "direction",
              viewingDirection === 1 ? "rtl" : "ltr"
            )
          ]
        ),
        A2(
          $elm$core$List$map,
          A3($author$project$View$Sidebar$viewThumbnail, viewMode, shiftByOne, selectedIndex),
          A2($elm$core$List$indexedMap, $elm$core$Tuple$pair, pages)
        )
      );
    }
  );
  var $author$project$View$Sidebar$viewSidebarPanel = function(model) {
    var maybeManifest = $author$project$Model$currentManifest(model);
    var hasContents = (function() {
      if (!maybeManifest.$) {
        var manifest = maybeManifest.a;
        return A2(
          $elm$core$Maybe$withDefault,
          false,
          A2(
            $elm$core$Maybe$map,
            A2($elm$core$Basics$composeR, $elm$core$List$isEmpty, $elm$core$Basics$not),
            $author$project$IIIF$Manifest$toRanges(manifest)
          )
        );
      } else {
        return false;
      }
    })();
    var contentsTab = hasContents ? _List_fromArray(
      [
        A4($author$project$View$Sidebar$viewSidebarTab, model.D, 3, "Contents", $author$project$Msg$UserToggledContents)
      ]
    ) : _List_Nil;
    var contentsPane = hasContents ? _List_fromArray(
      [
        A3(
          $author$project$View$Sidebar$viewSidebarPane,
          model.D,
          3,
          $author$project$View$Sidebar$viewContentsContent(model)
        )
      ]
    ) : _List_Nil;
    var appliedStyles = A3(
      $author$project$Styles$styleIf,
      !$author$project$View$Sidebar$isSidebarVisible(model.D),
      $author$project$Styles$sidebarPanelHidden,
      A3($author$project$Styles$styleIf, model.b9, $author$project$Styles$sidebarPanelFullscreen, $author$project$Styles$sidebarPanel)
    );
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css(appliedStyles),
          A2(
            $rtfeldman$elm_css$Html$Styled$Attributes$style,
            "width",
            $author$project$View$Sidebar$isSidebarVisible(model.D) ? $elm$core$String$fromInt(model.dJ) + "px" : "0px"
          )
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$sidebarTabs)
              ]
            ),
            _Utils_ap(
              _List_fromArray(
                [
                  A4($author$project$View$Sidebar$viewSidebarTab, model.D, 1, "Thumbnails", $author$project$Msg$UserToggledThumbnails),
                  A4($author$project$View$Sidebar$viewSidebarTab, model.D, 2, "Metadata", $author$project$Msg$UserToggledMetadata)
                ]
              ),
              contentsTab
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$sidebarContent)
              ]
            ),
            _Utils_ap(
              _List_fromArray(
                [
                  A3(
                    $author$project$View$Sidebar$viewSidebarPane,
                    model.D,
                    1,
                    A2(
                      $author$project$View$Sidebar$viewThumbnails,
                      {
                        b9: model.b9,
                        V: model.V,
                        bG: model.bG,
                        aE: model.aE,
                        bN: model.bN,
                        fu: A2(
                          $elm$core$Maybe$withDefault,
                          0,
                          A2($elm$core$Maybe$map, $author$project$IIIF$Manifest$toViewingDirection, maybeManifest)
                        )
                      },
                      model.dA
                    )
                  ),
                  A3(
                    $author$project$View$Sidebar$viewSidebarPane,
                    model.D,
                    2,
                    $author$project$View$Sidebar$viewMetadataContent(model)
                  )
                ]
              ),
              contentsPane
            )
          )
        ]
      )
    );
  };
  var $author$project$Msg$UserStartedSidebarResize = function(a) {
    return { $: 41, a };
  };
  var $author$project$Styles$sidebarResizer = $author$project$Styles$resizerBase;
  var $author$project$Styles$sidebarResizerHidden = $author$project$Styles$resizerHidden;
  var $author$project$View$Sidebar$viewSidebarResizer = function(model) {
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css(
            A3(
              $author$project$Styles$styleIf,
              !$author$project$View$Sidebar$isSidebarVisible(model.D),
              $author$project$Styles$sidebarResizerHidden,
              $author$project$Styles$sidebarResizer
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$Events$on,
            "mousedown",
            A2(
              $elm$json$Json$Decode$map,
              $author$project$Msg$UserStartedSidebarResize,
              A2($elm$json$Json$Decode$field, "clientX", $elm$json$Json$Decode$int)
            )
          )
        ]
      ),
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$text("\u22EE")
        ]
      )
    );
  };
  var $author$project$Msg$UserClickedOpenManifestInfo = { $: 22 };
  var $author$project$Msg$UserClickedOpenPageView = { $: 17 };
  var $author$project$Msg$UserClickedZoomIn = { $: 43 };
  var $author$project$Msg$UserClickedZoomOut = { $: 44 };
  var $author$project$Msg$UserToggledFullscreen = { $: 26 };
  var $author$project$Msg$UserToggledShiftByOne = { $: 32 };
  var $author$project$Msg$UserToggledSidebar = { $: 31 };
  var $author$project$Msg$UserToggledTwoUp = { $: 34 };
  var $author$project$Styles$canvasToolbar = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(0)
      ),
      $rtfeldman$elm_css$Css$width(
        $rtfeldman$elm_css$Css$pct(100)
      )
    ]
  );
  var $author$project$Styles$canvasToolbarSection = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$displayFlex,
      $rtfeldman$elm_css$Css$alignItems($rtfeldman$elm_css$Css$center)
    ]
  );
  var $rtfeldman$elm_css$Css$marginLeft = $rtfeldman$elm_css$Css$prop1("margin-left");
  var $author$project$Styles$canvasToolbarSectionRight = _Utils_ap(
    $author$project$Styles$canvasToolbarSection,
    _List_fromArray(
      [
        $rtfeldman$elm_css$Css$marginLeft($rtfeldman$elm_css$Css$auto)
      ]
    )
  );
  var $author$project$View$Icons$info = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M256 48a208 208 0 1 1 0 416 208 208 0 1 1 0-416zm0 464A256 256 0 1 0 256 0a256 256 0 1 0 0 512zM216 336c-13.3 0-24 10.7-24 24s10.7 24 24 24h80c13.3 0 24-10.7 24-24s-10.7-24-24-24h-8V248c0-13.3-10.7-24-24-24H216c-13.3 0-24 10.7-24 24s10.7 24 24 24h24v64H216zm40-144a32 32 0 1 0 0-64 32 32 0 1 0 0 64z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Helpers$isJust = function(maybeVal) {
    if (!maybeVal.$) {
      return true;
    } else {
      return false;
    }
  };
  var $author$project$View$Helpers$isNothing = function(maybeVal) {
    return !$author$project$View$Helpers$isJust(maybeVal);
  };
  var $author$project$View$Icons$openingPageView = A2(
    $author$project$View$Icons$icon,
    "0 0 576 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M156 32C100.6 32 48.8 46.6 27.1 53.6C10.3 59 0 74.5 0 91.1V403.5c0 26.1 24 44.2 48 40.2c19.8-3.3 54.8-7.7 100-7.7c54 0 97.5 25.5 112.5 35.6c7.5 5 16.8 8.4 27 8.4c11.5 0 21.6-4.2 29.3-9.9C330.2 460.3 369.1 436 428 436c47.7 0 80.5 4 99 7.2c23.9 4.1 49-13.8 49-40.6V91.1c0-16.5-10.3-32.1-27.1-37.5C527.2 46.6 475.4 32 420 32c-36.8 0-71.8 6.4-97.4 12.7c-12.8 3.2-23.5 6.3-30.9 8.7c-1.3 .4-2.6 .8-3.7 1.2c-1.1-.4-2.4-.8-3.7-1.2c-7.5-2.4-18.1-5.5-30.9-8.7C227.8 38.4 192.8 32 156 32zM264 97.3V417.9C238 404.2 196.8 388 148 388c-42.9 0-77.4 3.7-100 7.1V97.3C70.3 90.6 112.4 80 156 80c31.6 0 62.6 5.6 85.9 11.3c8.6 2.1 16.1 4.2 22.1 6zm48 319.2V97.3c6-1.8 13.5-3.9 22.1-6C357.4 85.6 388.4 80 420 80c43.6 0 85.7 10.6 108 17.3V394.7c-21.7-3.3-54.9-6.7-100-6.7c-51.4 0-90.8 15-116 28.6z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$pageViewOpen = A2(
    $author$project$View$Icons$icon,
    "0 0 384 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M64 464c-8.8 0-16-7.2-16-16V64c0-8.8 7.2-16 16-16H224v80c0 17.7 14.3 32 32 32h80V448c0 8.8-7.2 16-16 16H64zM64 0C28.7 0 0 28.7 0 64V448c0 35.3 28.7 64 64 64H320c35.3 0 64-28.7 64-64V154.5c0-17-6.7-33.3-18.7-45.3L274.7 18.7C262.7 6.7 246.5 0 229.5 0H64zM272 304c0-53-43-96-96-96s-96 43-96 96s43 96 96 96c17.8 0 34.4-4.8 48.7-13.2L263 425.1c9.4 9.4 24.6 9.4 33.9 0s9.4-24.6 0-33.9l-38.3-38.3c8.5-14.3 13.3-31 13.3-48.9zm-96-48a48 48 0 1 1 0 96 48 48 0 1 1 0-96z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$scrollingPageView = A2(
    $author$project$View$Icons$icon,
    "0 0 384 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M64 48c-8.8 0-16 7.2-16 16V448c0 8.8 7.2 16 16 16H320c8.8 0 16-7.2 16-16V64c0-8.8-7.2-16-16-16H64zM0 64C0 28.7 28.7 0 64 0H320c35.3 0 64 28.7 64 64V448c0 35.3-28.7 64-64 64H64c-35.3 0-64-28.7-64-64V64zm120 64H264c13.3 0 24 10.7 24 24s-10.7 24-24 24H120c-13.3 0-24-10.7-24-24s10.7-24 24-24zm0 96H264c13.3 0 24 10.7 24 24s-10.7 24-24 24H120c-13.3 0-24-10.7-24-24s10.7-24 24-24zm0 96h48c13.3 0 24 10.7 24 24s-10.7 24-24 24H120c-13.3 0-24-10.7-24-24s10.7-24 24-24z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$shiftLeft = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M7 273c-9.4-9.4-9.4-24.6 0-33.9L135 111c9.4-9.4 24.6-9.4 33.9 0s9.4 24.6 0 33.9l-87 87L328 232c13.3 0 24 10.7 24 24s-10.7 24-24 24L81.9 280l87 87c9.4 9.4 9.4 24.6 0 33.9s-24.6 9.4-33.9 0L7 273zM344 80c-13.3 0-24-10.7-24-24s10.7-24 24-24l80 0c48.6 0 88 39.4 88 88l0 272c0 48.6-39.4 88-88 88l-80 0c-13.3 0-24-10.7-24-24s10.7-24 24-24l80 0c22.1 0 40-17.9 40-40l0-272c0-22.1-17.9-40-40-40l-80 0z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$shiftRight = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M505 273c9.4-9.4 9.4-24.6 0-33.9L377 111c-9.4-9.4-24.6-9.4-33.9 0s-9.4 24.6 0 33.9l87 87L184 232c-13.3 0-24 10.7-24 24s10.7 24 24 24l246.1 0-87 87c-9.4 9.4-9.4 24.6 0 33.9s24.6 9.4 33.9 0L505 273zM168 80c13.3 0 24-10.7 24-24s-10.7-24-24-24L88 32C39.4 32 0 71.4 0 120L0 392c0 48.6 39.4 88 88 88l80 0c13.3 0 24-10.7 24-24s-10.7-24-24-24l-80 0c-22.1 0-40-17.9-40-40l0-272c0-22.1 17.9-40 40-40l80 0z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$Styles$canvasLabel = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B)
    ]
  );
  var $author$project$Styles$canvasLabelFullscreen = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.aa)
    ]
  );
  var $author$project$View$Toolbar$viewCurrentLabel = function(model) {
    var labelText = (function() {
      var _v0 = model.V;
      if (!_v0.$) {
        var index = _v0.a;
        if (!!model.bN) {
          var startIndex = A3($author$project$Model$pageViewStartIndex, model.bN, model.bG, index);
          var secondLabel = A2(
            $elm$core$Maybe$map,
            function($) {
              return $.f8;
            },
            A2($author$project$Model$getPageAt, startIndex + 1, model)
          );
          var firstLabel = A2(
            $elm$core$Maybe$map,
            function($) {
              return $.f8;
            },
            A2($author$project$Model$getPageAt, startIndex, model)
          );
          var _v1 = _Utils_Tuple2(firstLabel, secondLabel);
          if (!_v1.a.$) {
            var left = _v1.a.a;
            if (model.bG && !startIndex) {
              return left;
            } else {
              if (!secondLabel.$) {
                var right = secondLabel.a;
                return left + (" / " + right);
              } else {
                return left;
              }
            }
          } else {
            return "";
          }
        } else {
          return A2(
            $elm$core$Maybe$withDefault,
            "",
            A2(
              $elm$core$Maybe$map,
              function($) {
                return $.f8;
              },
              A2($author$project$Model$getPageAt, index, model)
            )
          );
        }
      } else {
        return "";
      }
    })();
    var labelStyles = model.b9 ? _Utils_ap($author$project$Styles$canvasLabel, $author$project$Styles$canvasLabelFullscreen) : $author$project$Styles$canvasLabel;
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css(labelStyles)
        ]
      ),
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$text(labelText)
        ]
      )
    );
  };
  var $author$project$Styles$status = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$fontSize($author$project$Theme$theme.Z),
      $rtfeldman$elm_css$Css$marginBottom(
        $rtfeldman$elm_css$Css$px(12)
      ),
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.B)
    ]
  );
  var $author$project$Styles$statusError = _List_fromArray(
    [
      $rtfeldman$elm_css$Css$color($author$project$Theme$theme.fN)
    ]
  );
  var $author$project$View$Toolbar$viewStatus = function(model) {
    var maybeStatus = (function() {
      var _v0 = model.O;
      switch (_v0.$) {
        case 0:
          return $elm$core$Maybe$Nothing;
        case 1:
          return $elm$core$Maybe$Just(
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$status)
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text("Loading...")
                ]
              )
            )
          );
        case 2:
          return $elm$core$List$isEmpty(model.fn) ? $elm$core$Maybe$Just(
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$status)
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text("No canvases found in this manifest.")
                ]
              )
            )
          ) : $elm$core$Maybe$Nothing;
        case 3:
          var _v1 = model.aR;
          switch (_v1.$) {
            case 0:
              return $elm$core$Maybe$Just(
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$status)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text("Select a manifest from the collection to view.")
                    ]
                  )
                )
              );
            case 1:
              return $elm$core$Maybe$Just(
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$status)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text("Select a manifest from the collection to view.")
                    ]
                  )
                )
              );
            case 2:
              return $elm$core$List$isEmpty(model.fn) ? $elm$core$Maybe$Just(
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$status)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text("Select a manifest from the collection to view.")
                    ]
                  )
                )
              ) : $elm$core$Maybe$Nothing;
            default:
              var message = _v1.a;
              return $elm$core$Maybe$Just(
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css(
                        _Utils_ap($author$project$Styles$status, $author$project$Styles$statusError)
                      )
                    ]
                  ),
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$text(message)
                    ]
                  )
                )
              );
          }
        default:
          var message = _v0.a;
          return $elm$core$Maybe$Just(
            A2(
              $rtfeldman$elm_css$Html$Styled$div,
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$Attributes$css(
                    _Utils_ap($author$project$Styles$status, $author$project$Styles$statusError)
                  )
                ]
              ),
              _List_fromArray(
                [
                  $rtfeldman$elm_css$Html$Styled$text(message)
                ]
              )
            )
          );
      }
    })();
    return A2($author$project$View$Helpers$viewMaybe, $elm$core$Basics$identity, maybeStatus);
  };
  var $author$project$View$Icons$zoomIn = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M208 48a160 160 0 1 1 0 320 160 160 0 1 1 0-320zm0 368c48.8 0 93.7-16.8 129.1-44.9L471 505c9.4 9.4 24.6 9.4 33.9 0s9.4-24.6 0-33.9L371.1 337.1C399.2 301.7 416 256.8 416 208C416 93.1 322.9 0 208 0S0 93.1 0 208S93.1 416 208 416zM184 296c0 13.3 10.7 24 24 24s24-10.7 24-24V232h64c13.3 0 24-10.7 24-24s-10.7-24-24-24H232V120c0-13.3-10.7-24-24-24s-24 10.7-24 24v64H120c-13.3 0-24 10.7-24 24s10.7 24 24 24h64v64z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Icons$zoomOut = A2(
    $author$project$View$Icons$icon,
    "0 0 512 512",
    _List_fromArray(
      [
        A2(
          $rtfeldman$elm_css$Svg$Styled$path,
          _List_fromArray(
            [
              $rtfeldman$elm_css$Svg$Styled$Attributes$d("M208 48a160 160 0 1 1 0 320 160 160 0 1 1 0-320zm0 368c48.8 0 93.7-16.8 129.1-44.9L471 505c9.4 9.4 24.6 9.4 33.9 0s9.4-24.6 0-33.9L371.1 337.1C399.2 301.7 416 256.8 416 208C416 93.1 322.9 0 208 0S0 93.1 0 208S93.1 416 208 416zM136 184c-13.3 0-24 10.7-24 24s10.7 24 24 24H280c13.3 0 24-10.7 24-24s-10.7-24-24-24H136z")
            ]
          ),
          _List_Nil
        )
      ]
    )
  );
  var $author$project$View$Toolbar$viewToolbar = function(model) {
    var controlsDisabled = $author$project$View$Helpers$isNothing(
      $author$project$Model$currentManifest(model)
    );
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_fromArray(
        [
          $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$canvasToolbar)
        ]
      ),
      _List_fromArray(
        [
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$canvasToolbarSection)
              ]
            ),
            _List_fromArray(
              [
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$zoomOut,
                    eC: model.b9,
                    f8: "Zoom Out",
                    dz: controlsDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserClickedZoomOut)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$zoomIn,
                    eC: model.b9,
                    f8: "Zoom In",
                    dz: controlsDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserClickedZoomIn)
                  }
                )
              ]
            )
          ),
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$canvasToolbarSectionRight)
              ]
            ),
            _List_fromArray(
              [
                $author$project$View$Toolbar$viewStatus(model),
                $author$project$View$Toolbar$viewCurrentLabel(model),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$pageViewOpen,
                    eC: model.b9,
                    f8: "Page View",
                    dz: controlsDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserClickedOpenPageView)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: $author$project$View$Icons$info,
                    eC: model.b9,
                    f8: "Manifest Info",
                    dz: controlsDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserClickedOpenManifestInfo)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: !model.bN ? $author$project$View$Icons$openingPageView : $author$project$View$Icons$scrollingPageView,
                    eC: model.b9,
                    f8: !model.bN ? "Two Page" : "One Page",
                    dz: controlsDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserToggledTwoUp)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: model.bG ? $author$project$View$Icons$shiftLeft : $author$project$View$Icons$shiftRight,
                    eC: model.b9,
                    f8: "Shift Page",
                    dz: controlsDisabled || !model.bN ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserToggledShiftByOne)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: !!model.D ? $author$project$View$Icons$hideSidebar : $author$project$View$Icons$showSidebar,
                    eC: model.b9,
                    f8: !!model.D ? "Hide Sidebar" : "Show Sidebar",
                    dz: controlsDisabled ? $elm$core$Maybe$Nothing : $elm$core$Maybe$Just($author$project$Msg$UserToggledSidebar)
                  }
                ),
                $author$project$View$Helpers$viewButton(
                  {
                    eu: model.b9 ? $author$project$View$Icons$fromFullscreen : $author$project$View$Icons$toFullscreen,
                    eC: model.b9,
                    f8: model.b9 ? "Exit Full" : "Fullscreen",
                    dz: $elm$core$Maybe$Just($author$project$Msg$UserToggledFullscreen)
                  }
                )
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$View$view = function(model) {
    var appStyles = model.b9 ? _Utils_ap($author$project$Styles$app, $author$project$Styles$appFullscreen) : $author$project$Styles$app;
    var appBodyStyles = model.b9 ? _Utils_ap($author$project$Styles$appBody, $author$project$Styles$appBodyFullscreen) : $author$project$Styles$appBody;
    return A2(
      $rtfeldman$elm_css$Html$Styled$div,
      _List_Nil,
      _List_fromArray(
        [
          $author$project$Styles$globalStyles,
          A2(
            $rtfeldman$elm_css$Html$Styled$div,
            _List_fromArray(
              [
                $rtfeldman$elm_css$Html$Styled$Attributes$css(appStyles)
              ]
            ),
            _List_fromArray(
              [
                $author$project$View$viewManifestTitle(model),
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$appHeader)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $author$project$View$Toolbar$viewToolbar(model)
                    ]
                  )
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css(appBodyStyles)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $author$project$View$CollectionExplorer$viewCollectionSidebar(model),
                      $author$project$View$CollectionExplorer$viewCollectionResizer(model),
                      A2(
                        $rtfeldman$elm_css$Html$Styled$div,
                        _List_fromArray(
                          [
                            $rtfeldman$elm_css$Html$Styled$Attributes$css(
                              $author$project$View$canvasColumnStyles(model.b9)
                            )
                          ]
                        ),
                        _List_fromArray(
                          [
                            A3(
                              $author$project$View$viewCanvas,
                              model.b9,
                              model.ax,
                              $author$project$View$hasCollectionSidebar(model)
                            )
                          ]
                        )
                      ),
                      $author$project$View$Sidebar$viewSidebarResizer(model),
                      $author$project$View$Sidebar$viewSidebarPanel(model)
                    ]
                  )
                ),
                A2(
                  $rtfeldman$elm_css$Html$Styled$div,
                  _List_fromArray(
                    [
                      $rtfeldman$elm_css$Html$Styled$Attributes$css($author$project$Styles$requiredStatementDock)
                    ]
                  ),
                  _List_fromArray(
                    [
                      $author$project$View$viewRequiredStatement(model)
                    ]
                  )
                ),
                $author$project$View$PageViewModal$viewPageViewModal(model),
                $author$project$View$ManifestInfoModal$viewManifestInfoModal(model)
              ]
            )
          )
        ]
      )
    );
  };
  var $author$project$Main$main = $elm$browser$Browser$element(
    {
      f5: $author$project$Main$init,
      gY: $author$project$Main$subscriptions,
      g5: $author$project$Main$update,
      g9: A2($elm$core$Basics$composeR, $author$project$View$view, $rtfeldman$elm_css$Html$Styled$toUnstyled)
    }
  );
  var Elm = { "Main": { "init": $author$project$Main$main(
    A2(
      $elm$json$Json$Decode$andThen,
      function(showTitle) {
        return A2(
          $elm$json$Json$Decode$andThen,
          function(showSidebar) {
            return A2(
              $elm$json$Json$Decode$andThen,
              function(objectData) {
                return A2(
                  $elm$json$Json$Decode$andThen,
                  function(acceptHeaders) {
                    return $elm$json$Json$Decode$succeed(
                      { aG: acceptHeaders, dx: objectData, dI: showSidebar, cJ: showTitle }
                    );
                  },
                  A2(
                    $elm$json$Json$Decode$field,
                    "acceptHeaders",
                    $elm$json$Json$Decode$list($elm$json$Json$Decode$string)
                  )
                );
              },
              A2($elm$json$Json$Decode$field, "objectData", $elm$json$Json$Decode$string)
            );
          },
          A2($elm$json$Json$Decode$field, "showSidebar", $elm$json$Json$Decode$bool)
        );
      },
      A2($elm$json$Json$Decode$field, "showTitle", $elm$json$Json$Decode$bool)
    )
  )(0) } };

  // src/diva.ts
  var Diva = class {
    constructor(rootId, flags) {
      this.mainViewer = document.getElementById("main-viewer");
      this.filterViewer = null;
      this.filterViewerElement = document.getElementById("filter-viewer");
      this.filterOptions = null;
      this.filterViewerFlipped = false;
      this.currentFilterTileSource = null;
      this.pendingFilterPreview = null;
      this.filterPreviewRetries = 0;
      const root = document.getElementById(rootId);
      if (!root) {
        throw new Error(`Missing root element: ${rootId}`);
      }
      this.root = root;
      this.handlePageChangeBound = this.handlePageChange.bind(this);
      this.handleZoomChangeBound = this.handleZoomChange.bind(this);
      this.handleLoadingChangeBound = this.handleLoadingChange.bind(this);
      this.handleFullscreenChangeBound = this.handleFullscreenChange.bind(this);
      this.app = Elm.Main.init({
        node: root,
        flags: {
          objectData: flags.objectData,
          acceptHeaders: flags.acceptHeaders || [],
          showSidebar: flags.showSidebar !== false,
          showTitle: flags.showTitle !== false
        }
      });
      this.bindPorts();
      this.bindPageChange();
      this.bindFullscreenChange();
      this.bindZoomChange();
      this.bindLoadingChange();
    }
    bindPorts() {
      this.getPort("tileSourcesUpdated").subscribe((tileSources) => {
        this.callViewerMethod("setTileSources", tileSources);
      });
      this.getPort("pageAspectsUpdated").subscribe((aspects) => {
        this.callViewerMethod("setPageAspects", aspects);
      });
      this.getPort("zoomLevelUpdated").subscribe((zoom) => {
        this.callViewerMethod("setZoomLevel", zoom);
      });
      this.getPort("zoomBy").subscribe((factor) => {
        this.callViewerMethod("zoomBy", factor);
      });
      this.getPort("scrollToIndex").subscribe((index) => {
        this.callViewerMethod("scrollToIndex", index);
      });
      this.getPort("filterPreviewUpdated").subscribe((payload) => {
        if (!payload) {
          return;
        }
        this.pendingFilterPreview = payload;
        this.applyFilterPreview();
      });
      this.getPort("setFullscreen").subscribe((enabled) => {
        this.setFullscreen(enabled);
      });
      this.getPort("saveFilteredImage").subscribe(() => {
        this.saveFilteredImage();
      });
      this.getPort("layoutConfigUpdated").subscribe((config) => {
        if (this.callViewerMethod("setLayoutConfig", config.mode, config.direction)) {
          return;
        }
        this.callViewerMethod("setViewingDirection", config.direction);
        this.callViewerMethod("setLayoutMode", config.mode);
      });
      this.getPort("layoutModeUpdated").subscribe((mode) => {
        this.callViewerMethod("setLayoutMode", mode);
      });
    }
    ensureMainViewer() {
      if (!this.mainViewer) {
        this.mainViewer = document.getElementById("main-viewer");
      }
      return this.mainViewer;
    }
    applyFilterPreview() {
      if (!this.pendingFilterPreview) {
        return;
      }
      const element = this.ensureFilterViewerElement();
      if (!element) {
        if (this.filterPreviewRetries < 10) {
          this.filterPreviewRetries += 1;
          requestAnimationFrame(() => this.applyFilterPreview());
        }
        return;
      }
      const payload = this.pendingFilterPreview;
      this.pendingFilterPreview = null;
      this.filterPreviewRetries = 0;
      this.filterOptions = payload.filters || null;
      this.ensureFilterViewer();
      if (this.filterViewer) {
        const tileSourceChanged = this.currentFilterTileSource !== payload.tileSource;
        if (tileSourceChanged) {
          this.currentFilterTileSource = payload.tileSource;
          this.filterViewer.open(payload.tileSource);
        } else {
          this.applyFilterOptions();
        }
      }
    }
    bindPageChange() {
      this.bindViewerEvent("diva-page-change", this.handlePageChangeBound);
    }
    bindFullscreenChange() {
      document.addEventListener("fullscreenchange", this.handleFullscreenChangeBound);
    }
    bindZoomChange() {
      this.bindViewerEvent("diva-zoom-change", this.handleZoomChangeBound);
    }
    bindLoadingChange() {
      this.bindViewerEvent("diva-loading-change", this.handleLoadingChangeBound);
    }
    destroy() {
      this.removeViewerEvent("diva-page-change", this.handlePageChangeBound);
      this.removeViewerEvent("diva-zoom-change", this.handleZoomChangeBound);
      this.removeViewerEvent("diva-loading-change", this.handleLoadingChangeBound);
      document.removeEventListener("fullscreenchange", this.handleFullscreenChangeBound);
    }
    setFullscreen(enabled) {
      if (enabled) {
        if (document.fullscreenElement) {
          return;
        }
        if (!document.fullscreenEnabled) {
          return;
        }
        const request = this.root.requestFullscreen();
        if (request && typeof request.catch === "function") {
          request.catch(() => {
          });
        }
        return;
      }
      if (!document.fullscreenElement) {
        return;
      }
      const exit = document.exitFullscreen();
      if (exit && typeof exit.catch === "function") {
        exit.catch(() => {
        });
      }
    }
    handlePageChange(event) {
      const detail = event.detail;
      if (!detail || typeof detail.index !== "number") {
        return;
      }
      this.getPort("pageIndexChanged").send(detail.index);
    }
    handleZoomChange(event) {
      const detail = event.detail;
      if (!detail || typeof detail.zoom !== "number") {
        return;
      }
      this.getPort("zoomChanged").send(detail.zoom);
    }
    handleLoadingChange(event) {
      const detail = event.detail;
      if (!detail || typeof detail.loading !== "boolean") {
        return;
      }
      this.getPort("viewerLoadingChanged").send(detail.loading);
    }
    handleFullscreenChange() {
      const isFullscreen = Boolean(document.fullscreenElement);
      this.getPort("fullscreenChanged").send(isFullscreen);
    }
    ensureFilterViewer() {
      if (this.filterViewer || !this.filterViewerElement) {
        return;
      }
      this.filterViewer = OpenSeadragon({
        element: this.filterViewerElement,
        showNavigationControl: false,
        preserveViewport: true,
        visibilityRatio: 0,
        drawer: "canvas",
        crossOriginPolicy: "Anonymous",
        loadTilesWithAjax: true,
        ajaxWithCredentials: false
      });
      this.filterViewer.addHandler("open", () => {
        var _a;
        const drawer = (_a = this.filterViewer) == null ? void 0 : _a.drawer;
        const canvas = drawer && drawer.canvas ? drawer.canvas : null;
        if (canvas && typeof canvas.getContext === "function") {
          const context = canvas.getContext("2d", { willReadFrequently: true });
          if (context) {
            drawer.context = context;
          }
        }
        if (this.filterViewer && this.filterViewer.viewport) {
          this.filterViewer.viewport.fitBounds(this.filterViewer.world.getHomeBounds(), true);
        }
        this.filterViewerFlipped = false;
        this.applyFilterOptions();
      });
    }
    ensureFilterViewerElement() {
      const element = document.getElementById("filter-viewer");
      if (!element) {
        this.filterViewerElement = null;
        return null;
      }
      if (this.filterViewerElement !== element || !element.isConnected) {
        if (this.filterViewer && typeof this.filterViewer.destroy === "function") {
          this.filterViewer.destroy();
        }
        this.filterViewer = null;
        this.currentFilterTileSource = null;
        this.filterViewerFlipped = false;
        this.filterViewerElement = element;
      }
      return this.filterViewerElement;
    }
    applyFilterOptions() {
      var _a, _b;
      if (!this.filterViewer || typeof this.filterViewer.setFilterOptions !== "function") {
        return;
      }
      const options = buildFilterOptions(this.filterOptions);
      this.filterViewer.setFilterOptions(options);
      if (this.filterViewer.viewport) {
        const rotation = ((_a = this.filterOptions) == null ? void 0 : _a.rotation) || 0;
        this.filterViewer.viewport.setRotation(rotation);
        const shouldFlip = Boolean((_b = this.filterOptions) == null ? void 0 : _b.flip);
        const viewport = this.filterViewer.viewport;
        if (typeof viewport.toggleFlip === "function") {
          let isFlipped = this.filterViewerFlipped;
          if (typeof viewport.getFlip === "function") {
            isFlipped = Boolean(viewport.getFlip());
          }
          if (shouldFlip != isFlipped) {
            viewport.toggleFlip();
            this.filterViewerFlipped = shouldFlip;
          }
        }
      }
    }
    saveFilteredImage() {
      if (!this.filterViewer) {
        return;
      }
      const drawer = this.filterViewer.drawer;
      const canvas = drawer && drawer.canvas ? drawer.canvas : null;
      if (!canvas) {
        return;
      }
      try {
        const dataUrl = canvas.toDataURL("image/png");
        const link = document.createElement("a");
        link.href = dataUrl;
        link.download = `diva-filtered-${Date.now()}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } catch (error) {
        console.error("Failed to save filtered image", error);
      }
    }
    getPort(name) {
      const ports = this.app.ports;
      const port = ports ? ports[name] : void 0;
      if (!port) {
        throw new Error(`Missing Elm port: ${String(name)}`);
      }
      return port;
    }
    callViewerMethod(name, ...args) {
      const viewer = this.ensureMainViewer();
      if (!viewer) {
        return false;
      }
      const method = viewer[name];
      if (typeof method !== "function") {
        return false;
      }
      method.apply(viewer, args);
      return true;
    }
    bindViewerEvent(name, handler) {
      const viewer = this.ensureMainViewer();
      if (!viewer) {
        return;
      }
      viewer.removeEventListener(name, handler);
      viewer.addEventListener(name, handler);
    }
    removeViewerEvent(name, handler) {
      const viewer = this.ensureMainViewer();
      if (!viewer) {
        return;
      }
      viewer.removeEventListener(name, handler);
    }
  };
  var simpleFilterMappings = [
    { enabled: "thresholdEnabled", filter: "THRESHOLDING", args: ["threshold"] },
    { enabled: "brightnessEnabled", filter: "BRIGHTNESS", args: ["brightness"] },
    { enabled: "saturationEnabled", filter: "SATURATION", args: ["saturation"] },
    { enabled: "vibranceEnabled", filter: "VIBRANCE", args: ["vibrance"] },
    { enabled: "hueEnabled", filter: "HUE", args: ["hue"] },
    { enabled: "ccRedEnabled", filter: "CC_RED", args: ["ccRed"] },
    { enabled: "ccGreenEnabled", filter: "CC_GREEN", args: ["ccGreen"] },
    { enabled: "ccBlueEnabled", filter: "CC_BLUE", args: ["ccBlue"] },
    { enabled: "contrastEnabled", filter: "CONTRAST", args: ["contrast"] },
    { enabled: "gammaEnabled", filter: "GAMMA", args: ["gamma"] },
    { enabled: "grayscale", filter: "GREYSCALE" },
    { enabled: "invert", filter: "INVERT" },
    { enabled: "normalizeEnabled", filter: "BACKGROUND_NORMALIZE", args: ["normalizeStrength"] },
    { enabled: "unsharpEnabled", filter: "UNSHARP_MASK", args: ["unsharpAmount"] }
  ];
  var buildFilterOptions = (filters) => {
    var _a, _b;
    if (!filters) {
      return { filters: [], loadMode: "sync" };
    }
    const processors = [];
    for (const mapping of simpleFilterMappings) {
      if (filters[mapping.enabled]) {
        const filterArgs = (_b = (_a = mapping.args) == null ? void 0 : _a.map((key) => filters[key])) != null ? _b : [];
        processors.push(OpenSeadragon.Filters[mapping.filter](...filterArgs));
      }
    }
    if (filters.morphEnabled) {
      const comparator = filters.morphOperation === "dilate" ? Math.max : Math.min;
      processors.push(
        OpenSeadragon.Filters.MORPHOLOGICAL_OPERATION(filters.morphKernel, comparator)
      );
    }
    if (filters.convolutionEnabled) {
      const kernel = OpenSeadragon.Filters.CONVOLUTION_PRESET(filters.convolutionPreset || "");
      if (kernel) {
        processors.push(OpenSeadragon.Filters.CONVOLUTION(kernel));
      }
    }
    if (filters.colormapEnabled) {
      const colormap = OpenSeadragon.Filters.COLORMAP_PRESET(filters.colormapPreset || "");
      if (colormap) {
        processors.push(OpenSeadragon.Filters.COLORMAP(colormap, filters.colormapCenter));
      }
    }
    if (filters.pseudoColorEnabled) {
      processors.push(
        OpenSeadragon.Filters.PSEUDOCOLOR(
          filters.pseudoColorMode || "",
          filters.pseudoColorRed,
          filters.pseudoColorGreen,
          filters.pseudoColorBlue
        )
      );
    }
    if (filters.pcaEnabled) {
      processors.push(OpenSeadragon.Filters.PCA_COLOR(filters.pcaMode || ""));
    }
    if (filters.colorReplaceEnabled) {
      processors.push(OpenSeadragon.Filters.COLOR_REPLACE(
        filters.colorReplaceSource || "#ffffff",
        filters.colorReplaceTarget || "#ffffff",
        filters.colorReplaceTolerance,
        filters.colorReplaceBlend,
        filters.colorReplacePreserveLum
      ));
    }
    if (filters.adaptiveEnabled) {
      processors.push(OpenSeadragon.Filters.ADAPTIVE_THRESHOLD(
        filters.adaptiveWindow,
        filters.adaptiveOffset
      ));
    }
    if (processors.length === 0) {
      return { filters: [], loadMode: "sync" };
    }
    return { filters: { processors }, loadMode: "sync" };
  };
  window.Diva = Diva;
})();
