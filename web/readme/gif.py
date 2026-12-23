# /// script
# requires-python = ">=3.13"
# dependencies = ["pillow>=12"]
# ///
"""Joins screenshots into one animated GIF: gif.py output.gif first.png:1500 second.png:900"""

import sys
from pathlib import Path

from PIL import Image

WIDTH = 1600


def main() -> None:
    output, *frames = sys.argv[1:]
    paths, durations = zip(*(frame.rsplit(":", 1) for frame in frames), strict=True)
    images = [Image.open(path).convert("RGB") for path in paths]
    height = round(images[0].height * WIDTH / images[0].width)
    images = [image.resize((WIDTH, height), Image.Resampling.LANCZOS) for image in images]

    # One palette for all frames, so that what stays the same does not flicker. Maximum coverage
    # keeps colors that fill only a few pixels, such as the pink of the logo.
    sheet = Image.new("RGB", (WIDTH, height * len(images)))
    for i, image in enumerate(images):
        sheet.paste(image, (0, i * height))
    palette = sheet.quantize(256, method=Image.Quantize.MAXCOVERAGE)
    first, *rest = (i.quantize(palette=palette, dither=Image.Dither.NONE) for i in images)

    Path(output).parent.mkdir(parents=True, exist_ok=True)
    first.save(
        output,
        save_all=True,
        append_images=rest,
        duration=[int(ms) for ms in durations],
        loop=0,
        optimize=False,
    )


main()
