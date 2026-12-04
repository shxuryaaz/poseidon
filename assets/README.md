# Poseidon icons

The editable artwork is in `prod/Poseidon.vectorcraft`. Its two SVG exports are the graphite app tile in `prod/logo.svg` and the transparent paper mark in `prod/app-icon.icon/Assets/mark.svg`. The Apple Icon Composer project uses that mark on a solid background. All release channels share this identity.

Run `vp run icons:export` on macOS to regenerate the Apple, Linux, Windows and web icons. The Mac icon has an 824-pixel tile centered within a transparent 1024-pixel canvas. The web copies land in `apps/web/public`. Run `vp run icons:check` to check the results. The exporter supports Apple Icon Composer 1.6 and 2.x. Set `ICON_COMPOSER_TOOL` to choose another installed exporter.

Run `vp run icons:export:android` to regenerate the Android adaptive and notification icons and the light and dark mobile launch artwork. Android applies its own launcher mask.
