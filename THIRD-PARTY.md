# Credits and licenses

The [MIT license](LICENSE) applies to the original ShelfDial code. It excludes the ShelfDial name, logo, illustrations, bread model and pictures, and data. The following works retain their own terms.

## Data

[FreshRetailNet-50K](https://huggingface.co/datasets/Dingdong-Inc/FreshRetailNet-50K) by Dingdong-Inc is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). ShelfDial aggregated hourly stock records into histories, forecasts and evaluation results. The demo uses made-up names for the unnamed items and stores. Dingdong-Inc does not endorse this project.

## Bread

[Homemade Bread .::RAWscan::.](https://sketchfab.com/3d-models/homemade-bread-rawscan-f95a2e18d8454902a779360306d680c5) by Andrea Spognetta (Spogna) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The model and rendered pictures appear as Country Loaf. Color, surface textures and minor geometry were adjusted for ShelfDial.

## Fonts

Both fonts are bundled as Latin WOFF2 files, unchanged from the supplied web fonts, under the SIL Open Font License 1.1.

- [Instrument Sans](https://github.com/Instrument/instrument-sans), copyright 2022 The Instrument Sans Project Authors. [License](src/fonts/instrument-sans-OFL.txt)
- [Newsreader](https://github.com/productiontype/Newsreader), copyright 2020 The Newsreader Project Authors. [License](src/fonts/newsreader-OFL.txt)

## 3D rendering

[three.js](https://github.com/mrdoob/three.js) 0.188.0, copyright 2010–2026 three.js authors. [MIT license](src/loaf/three/LICENSE). The browser build is unchanged. GLTFLoader, BufferGeometryUtils and SkeletonUtils import the local copy of three.js.

The [meshoptimizer](https://github.com/zeux/meshoptimizer) 1.3 decoder is included unchanged in [meshopt_decoder.module.js](src/loaf/three/addons/libs/meshopt_decoder.module.js). Its MIT license follows.

Copyright (C) 2016-2026, by Arseny Kapoulkine

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
