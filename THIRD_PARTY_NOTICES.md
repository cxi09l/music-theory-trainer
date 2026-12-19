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

## FluidR3 GM acoustic grand piano preset

- Local file: `src/vendor/piano-fluidr3.js`
- Upstream project: [WebAudioFont data](https://github.com/surikov/webaudiofontdata)
- Upstream revision: `23ca907d4370a04fd89ca483a92915e4d6159ab9`
- Upstream file: [`sound/0000_FluidR3_GM_sf2_file.js`](https://github.com/surikov/webaudiofontdata/blob/23ca907d4370a04fd89ca483a92915e4d6159ab9/sound/0000_FluidR3_GM_sf2_file.js)
- SHA-256: `d50ed8e9fe511fe5016841a5355120a903a090374a6624d0a4179bcfda3b3cf5`
- Licence: [MIT](https://github.com/surikov/webaudiofontdata/blob/23ca907d4370a04fd89ca483a92915e4d6159ab9/LICENSE)
  for the WebAudioFont conversion, and
  [MIT](https://github.com/musescore/MuseScore/blob/2de5a45a9277a1352bf3312845ebd47d57f8c07b/share/sound/FluidR3Mono_License.md)
  for the underlying Fluid (R3) GM SoundFont samples

The local file is byte-for-byte identical to the pinned upstream file. It is a
WebAudioFont conversion of the acoustic grand piano (program 0) from the Fluid
(R3) General MIDI SoundFont. The upstream WebAudioFont data README points to
the licence file linked above for its FluidR3-derived presets, which carries
the original Fluid (R3) release statement quoted below. Both layers are covered
by the MIT License.

### Fluid (R3) SoundFont

> Fluid (R3) SoundFont
>
> Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
>
> I hereby release Fluid under the MIT license, as described in COPYING.

The FluidR3 COPYING terms:

> Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
>
> Permission is hereby granted, free of charge, to any person
> obtaining a copy of this software and associated documentation
> files (the "Software"), to deal in the Software without
> restriction, including without limitation the rights to use,
> copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the
> Software is furnished to do so, subject to the following
> conditions:
>
> The above copyright notice and this permission notice shall be
> included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
> EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
> OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
> NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
> HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
> WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
> FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
> OTHER DEALINGS IN THE SOFTWARE.

### WebAudioFont data conversion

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
