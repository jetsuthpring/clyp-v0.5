// text_box <image> ... : the biggest line of text laid over each picture (Apple Vision, on this computer), one line per image:
//   <height of its letters, fraction of the picture height> <width, fraction of the picture width> <lines of text> <the text>   (or "none")
// Used by find_pictures.py to drop pictures with a title or caption written over them (the owner: no bad pictures; a pin with
// "Cinematic" across it got through the CLIP judge). Built once into library/brain/bin by find_pictures.py.
import Foundation
import Vision
import AppKit

for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        print("none"); continue
    }
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
    let lines = (req.results ?? []).compactMap { o -> (Double, Double, String)? in
        guard let t = o.topCandidates(1).first, t.confidence > 0.5, t.string.count >= 3 else { return nil }
        return (Double(o.boundingBox.height), Double(o.boundingBox.width), t.string)
    }
    if let big = lines.max(by: { $0.0 * $0.1 < $1.0 * $1.1 }) {
        print(String(format: "%.4f %.4f %d %@", big.0, big.1, lines.count, big.2.replacingOccurrences(of: "\n", with: " ")))
    } else {
        print("none")
    }
}
