# Third-party notices

Motif includes the following vendored components. The revision and SHA-256
details identify the exact source files included in this repository.

## WebAudioFont Engine 3.0.04

- Local file: `src/vendor/webaudiofont-player.js`
- Upstream project: [WebAudioFont](https://github.com/surikov/webaudiofont)
- Upstream revision: `dc9545e78fa180ba9433f89e0703bcbf6ddb84a7`
- Upstream file: [`npm/dist/WebAudioFontPlayer.js`](https://github.com/surikov/webaudiofont/blob/dc9545e78fa180ba9433f89e0703bcbf6ddb84a7/npm/dist/WebAudioFontPlayer.js)
- SHA-256: `f3f3bae5fa47140eecc0c72834d3b4eaed16ca108f891456aa2625b86d3fb07f`
- Licence: [GNU General Public License v3.0 or later](https://github.com/surikov/webaudiofont/blob/dc9545e78fa180ba9433f89e0703bcbf6ddb84a7/LICENSE.md)

The local file is byte-for-byte identical to the pinned upstream file. Motif
is distributed under the same compatible licence. The complete GNU General
Public License v3.0 text is included in `LICENSE`.

## JCLive acoustic grand piano preset

- Local file: `src/vendor/piano-jclive.js`
- Upstream project: [WebAudioFont data](https://github.com/surikov/webaudiofontdata)
- Upstream revision: `c3b9d090f84a092e52d60c7920f00fdd7d9ea811`
- Upstream file: [`sound/0000_JCLive_sf2_file.js`](https://github.com/surikov/webaudiofontdata/blob/c3b9d090f84a092e52d60c7920f00fdd7d9ea811/sound/0000_JCLive_sf2_file.js)
- SHA-256: `201b5e975e6dfd30937c2c153f226e2ca5e0c413b778b5a4a22318d24381765a`
- Licence: [MIT](https://github.com/surikov/webaudiofontdata/blob/c3b9d090f84a092e52d60c7920f00fdd7d9ea811/LICENSE)

The local file is byte-for-byte identical to the pinned upstream file. The
upstream WebAudioFont data repository distributes this converted preset under
the following terms:

> MIT License
>
> Copyright (c) 2017 Srgy Surkv
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## VexFlow 5.12.0 (Bravura build)

- Local file: `src/vendor/vexflow-bravura.js`
- Upstream project: [VexFlow](https://github.com/vexflow/vexflow), npm package
  [`vexflow@5.12.0`](https://www.npmjs.com/package/vexflow/v/5.12.0)
- Upstream revision: `7852b82fa1f5f47f469ffbdfcc6704711cf20ac8` (from the file's header)
- Upstream file: `build/cjs/vexflow-bravura.js` in the npm package
- SHA-256: `3208747502759ab2ecb64e0383d06ead2afdccad49aeab094881ef68dfca8a3d`
- Licence texts: `src/vendor/licenses/vexflow/`

The local file is byte-for-byte identical to the upstream file. It bundles
four separately licensed components, each with its notice copied unmodified
from the npm package:

| Component | Licence | Notice |
|---|---|---|
| VexFlow | MIT | `VexFlow-LICENSE.txt`, `VexFlow-AUTHORS.md` |
| Bravura font (Steinberg Media Technologies GmbH), embedded as a data URI | SIL Open Font License 1.1 | `Bravura.txt` |
| Academico font (Steinberg Media Technologies GmbH), embedded as a data URI | SIL Open Font License 1.1 | `Academico.txt` |
| structured-clone-es (Andrea Giammarchi) | ISC | `structured-clone-es.md` |

The fonts are used unmodified, as embedded in the upstream build.
