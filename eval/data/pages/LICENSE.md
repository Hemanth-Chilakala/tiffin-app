# The test pages

**None of these is real handwriting, and none is a real document.** Every page is text written for Tiffin's
evaluation (`eval/data/letter.json` holds each page's exact words), typed in a Telugu typeface that looks handwritten,
and made to look like a phone photo by `eval/pages/render.py`: ink wobble, paper, ruled lines, tilt, perspective, blur,
shading and JPEG loss, drawn in a browser page with CSS and SVG noise and captured with headless Chrome. No
photographs, scans or textures from anywhere else are used. The two identity cards are invented and marked
"SPECIMEN - NOT REAL": the names and dates were made up, and the numbers are all zeros.

Real handwriting is harder than this. A typeface draws every letter the same way each time; a person does not.

## Typefaces

All from Google Fonts, all under the SIL Open Font License 1.1 (the licence text is in
[`public/fonts/OFL-AnekTelugu.txt`](../../../public/fonts/OFL-AnekTelugu.txt)). The fonts themselves are not in this
repository; only images rendered with them, which the OFL allows.

| Typeface | Copyright (from the font file) | Pages |
| --- | --- | --- |
| Timmana | (c) 2012 Andhrapradesh Society for Knowledge Networks (fonts.siliconandhra.org); (c) 2011 Sergiy Tkachenko, Reserved Font Names 'Sansus', 'Webissimo' | tomato, ginger-tea-instruction, kiran |
| Ponnala | (c) 2011 SiliconAndhra (fonts.siliconandhra.org) | chinnu, payasam |
| Gurajada | (c) 2012 SiliconAndhra (fonts.siliconandhra.org) | pesarattu, shopping-list |
| Dhurjati | (c) 2012 Andhrapradesh Society for Knowledge Networks (fonts.siliconandhra.org); (c) 2014 Google, Inc. | bujji, ragi-instruction |
| Akaya Telivigala | (c) 2015 The Akaya Telivigala Project Authors (github.com/vaishnavimurthy/Akaya-Telivigala) | pulihora |
| Mallanna (printed, for the cards) | (c) 2012 Andhrapradesh Society for Knowledge Networks (fonts.siliconandhra.org); (c) 2011 Vernon Adams, Reserved Font Name Nunito | id-card, ration-card |

To render the pages again, put the `*-Regular.ttf` files in one folder and run
`python eval/pages/render.py --fonts <that folder>` from the repository root.
