// eyes_open <image> [<image> ...]
// How open the eyes are in each still, with Apple Vision's face landmarks (built into macOS, nothing to install): prints one JSON line per
// image, {"file", "open", "size"}: open = the height of the less open eye over its width (0 when no face is found; a blink is about 0.1, open eyes
// 0.25 or more), size = the face's height in the frame. save_style.py uses it so a thumbnail never catches a blink.
import Foundation
import Vision
import CoreImage

for f in CommandLine.arguments.dropFirst() {
    var open = 0.0, size = 0.0
    if let img = CIImage(contentsOf: URL(fileURLWithPath: f)) {
        let req = VNDetectFaceLandmarksRequest()
        try? VNImageRequestHandler(ciImage: img, options: [:]).perform([req])
        let faces = (req.results ?? []).sorted { $0.boundingBox.height > $1.boundingBox.height }
        if let face = faces.first, let l = face.landmarks?.leftEye?.normalizedPoints, let r = face.landmarks?.rightEye?.normalizedPoints, l.count > 2, r.count > 2 {
            let ratio: ([CGPoint]) -> Double = { p in
                let xs = p.map { Double($0.x) }, ys = p.map { Double($0.y) }
                let w = (xs.max()! - xs.min()!), h = (ys.max()! - ys.min()!)
                return w > 0 ? h / w * Double(face.boundingBox.height / max(face.boundingBox.width, 0.0001)) * Double(img.extent.height / img.extent.width) : 0
            }
            open = min(ratio(l), ratio(r)); size = Double(face.boundingBox.height)
        }
    }
    let o = try! JSONSerialization.data(withJSONObject: ["file": f, "open": (open * 1000).rounded() / 1000, "size": (size * 1000).rounded() / 1000], options: [.sortedKeys])
    print(String(data: o, encoding: .utf8)!)
}
