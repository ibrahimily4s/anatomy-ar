# Anatomy AR

See muscles, blood vessels, organs, nerves and bones on real people, live through a phone or laptop camera.

**Open it:** https://ibrahimily4s.github.io/anatomy-ar/

## What it does

- Tracks up to 3 people and fits a 3D anatomy model to their pose in real time
- Front and back camera, or a photo
- Slider uncovers one layer at a time: skin, muscles, vessels, organs, nerves, bones
- Tap a part for its name and what it does, or search for it
- "In the room" mode stands a life-size body in front of you

Camera frames and photos are processed on the device and never uploaded.

## How it works

Plain JavaScript with no build step. Serve the folder over HTTPS or localhost.

| File | Job |
| --- | --- |
| `app.js` | Rendering, layers, camera, controls |
| `track.js` | Finds people with MoveNet MultiPose on TensorFlow.js |
| `rig.js` | Turns 2D keypoints into bone matrices and skins the mesh |
| `bytes.js` | Loads the model data |
| `facts.js` | One line about each body part |

Run locally: `python3 -m http.server`, then open http://localhost:8000

## Limits

It is a standard anatomy model fitted to a person's pose, not a scan of their body. For learning, not for diagnosis. Fingers and facial expressions are not tracked.

## Credits

Anatomy: BodyParts3D, The Database Center for Life Science (CC BY 4.0); female organs: Human Reference Atlas, HuBMAP (CC BY 4.0); female body: MakeHuman (CC0). Modified by [open-anatomy-3d](https://github.com/MervinR07/open-anatomy-3d) (CC BY 4.0). Full details in [ATTRIBUTION.md](ATTRIBUTION.md).
