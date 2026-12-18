// face_box <image> ... : the largest face in each still (Apple Vision, on this computer), one line per image:
//   x y w h   in pixels from the top-left (or "none")
// Used by cutout_fit.py. Built once into library/brain/bin by cutout_fit.py.
import Foundation
import Vision
import AppKit

for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        print("none"); continue
    }
    let W = Double(cg.width), H = Double(cg.height)
    let req = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
    let faces = (req.results ?? []).sorted { $0.boundingBox.width * $0.boundingBox.height > $1.boundingBox.width * $1.boundingBox.height }
    if let f = faces.first {
        let b = f.boundingBox
        print(String(format: "%.0f %.0f %.0f %.0f", b.minX * W, (1 - b.maxY) * H, b.width * W, b.height * H))
    } else {
        print("none")
    }
}
