# Exocharts reference (extracted for 1:1 matching)

Source: the user's licensed local install `C:\Exocharts` (Exocharts 3.7.0). Used to
match the mobile chart to the native desktop look. We reproduce the *look* from
observed pixels + their shipped theme/fonts; we do NOT copy their proprietary code.

## Can we copy their rendering code? No.
- Exocharts is a Java 21 desktop app. The chart is painted with Java2D (no HTML/CSS).
- Across all 99 `lib/*.jar`, only ~82 `org.ng.exocharts` classes ship in the clear
  (the `exo_map` fast hashmaps + logger + an 8-class bootstrap). The chart painter,
  color theme, and indicators are **packed/protected** and loaded at runtime.
- `app-resources.jar` is pure resources (0 `.class`): SVGs, PNGs, fonts, FlatLaf UI themes.
- No `java.exe` bundled (only the JRE libs + `Exocharts.exe` launcher), so bytecode
  isn't readily decompilable here anyway.
Conclusion: match via the theme file + fonts + rendered pixels, not code.

## Exo-Dark theme (exact hex) — from app-resources.jar `swing_resources/themes/Exo-Dark.theme.json`
Chrome:  bg #323333 | tabs/panel #2A2B2B | text #DFDFE0 | secondary #A9A9AA | muted #737374
         borders #414141 | separators #5A5B5C | accent/selection blue #1D7BED | focus #24648D
Button default blue: #206DE3 -> #1C61CA
Accents (icons.ColorPalette): Blue #3062d1 | Red #FC545B (status #FC4741, strong #DF1A21)
         Green #71bf47 | teal/passed #3AA87B | Yellow #e0c24c | Pink #F5539E | Purple #A453A5
         gold/search #f5bc2d
Chart canvas bg: near-black (~#141516, sampled; darker than the #323333 chrome).

## Chart footprint (from live screen capture) — Delta Ladder Profile
- Green up / red down candlesticks + horizontal volume-at-price bars extending right,
  colored BLUE = buys (ask/aggressor) / RED = sells (bid). Dotted YELLOW VWAP.
- Right-side volume profile (delta-colored). Level lines: dHigh/dOpen/dVAH/pwHigh/POC.
- Info line: `O H L C  Sells: .. Buys: ..  CL: Delta Ladder Profile  TXT: Bid-Ask`
- Settings: BTCUSD Bybit inverse, 15m (also 1h/5m tabs), Tick 10, TPO 2.
- Stacked panels: NL (net longs, green) / NS (net shorts, red) / DBars (CVD, yellow line) /
  OI (open interest, blue/red) + "Footprint bar statistics" strip (Vol/Delta/CVD/DMax/DMin).

## Fonts shipped (`app-resources.jar` skins/fnts/*.ttf) — 25 total
Primary family = NotoSansDisplay (Regular/Medium/Condensed/SemiCondensed) -> we inline
NotoSansDisplay_Condensed-Regular (OFL, safe to embed). Others: Roboto/RobotoCondensed/
RobotoMono, OpenSans, Lato, IBMPlexSans, SourceSansPro, Ubuntu, Play, PTSans, Mukta,
Yantramanav + proprietary Segoe UI / Tahoma / SF-Pro (do NOT redistribute those).

## Capture method (reusable, authorized own-machine)
PowerShell + user32: EnumWindows to find the Exo hwnd by title, ShowWindow(restore),
PrintWindow(hwnd, hdc, 2 = PW_RENDERFULLCONTENT) -> grabs the window even when occluded,
no focus-stealing (SetForegroundWindow loses to VS Code). Crop/upscale + GetPixel to sample.
