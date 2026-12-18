// faces_track <video> <out_dir> [samples_per_second=5]
// Finds every face with Apple's Vision framework (built into macOS, nothing to install), links detections into tracks,
// groups tracks into people, and writes <out_dir>/faces_raw.json plus one thumbnail per person (<out_dir>/faces/p<N>.jpg).
// Boxes are normalised 0-1 with the origin at the TOP-left of the upright picture (a phone video's rotation flag is applied).
import Foundation
import AVFoundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

struct Det { let t: Double; let x: Double; let y: Double; let w: Double; let h: Double }
final class Track { var dets: [Det] = []; var best: CGImage? = nil; var bestArea = 0.0; var print: VNFeaturePrintObservation? = nil; var person = -1 }

let args = CommandLine.arguments
guard args.count >= 3 else { FileHandle.standardError.write("usage: faces_track <video> <out_dir> [sps]\n".data(using: .utf8)!); exit(2) }
let src = URL(fileURLWithPath: args[1]), out = URL(fileURLWithPath: args[2]), sps = args.count > 3 ? Double(args[3]) ?? 5 : 5
try? FileManager.default.createDirectory(at: out.appendingPathComponent("faces"), withIntermediateDirectories: true)

let asset = AVURLAsset(url: src)
let vtrack = asset.tracks(withMediaType: .video).first, duration = asset.duration.seconds   // sync API: fine for a command-line tool
guard let track = vtrack, let reader = try? AVAssetReader(asset: asset) else { FileHandle.standardError.write("cannot read video\n".data(using: .utf8)!); exit(1) }
// the rotation flag (phones record sideways and flag it): Vision and the thumbnails work on the upright picture
let tf = track.preferredTransform
let orient: CGImagePropertyOrientation = (tf.a == 0 && tf.b == 1 && tf.c == -1 && tf.d == 0) ? .right
    : (tf.a == 0 && tf.b == -1 && tf.c == 1 && tf.d == 0) ? .left : (tf.a == -1 && tf.d == -1 && tf.b == 0 && tf.c == 0) ? .down : .up
let sideways = orient == .right || orient == .left
let output = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
output.alwaysCopiesSampleData = false
reader.add(output); reader.startReading()
let ci = CIContext(options: [.useSoftwareRenderer: false])

var tracks: [Track] = [], open: [Track] = [], nextT = 0.0, frameW = 0.0, frameH = 0.0, samples = 0
func iou(_ a: Det, _ b: Det) -> Double {
    let x1 = max(a.x, b.x), y1 = max(a.y, b.y), x2 = min(a.x + a.w, b.x + b.w), y2 = min(a.y + a.h, b.y + b.h)
    let i = max(0, x2 - x1) * max(0, y2 - y1); return i / (a.w * a.h + b.w * b.h - i + 1e-9)
}
while let sb = output.copyNextSampleBuffer() {
    let t = CMSampleBufferGetPresentationTimeStamp(sb).seconds
    if t + 1e-6 < nextT { continue }
    nextT = t + 1.0 / sps; samples += 1
    guard let pb = CMSampleBufferGetImageBuffer(sb) else { continue }
    let bw = Double(CVPixelBufferGetWidth(pb)), bh = Double(CVPixelBufferGetHeight(pb))
    frameW = sideways ? bh : bw; frameH = sideways ? bw : bh
    let req = VNDetectFaceRectanglesRequest()
    try? VNImageRequestHandler(cvPixelBuffer: pb, orientation: orient, options: [:]).perform([req])
    let found = (req.results ?? []).filter { $0.confidence > 0.6 && $0.boundingBox.width > 0.025 }
        .map { o -> Det in let b = o.boundingBox; return Det(t: t, x: b.minX, y: 1 - b.maxY, w: b.width, h: b.height) }
    open = open.filter { t - ($0.dets.last?.t ?? 0) < 1.2 }                     // a track survives a 1.2 s gap (turned head, B-roll)
    var used = Set<Int>()
    for d in found {
        var bestK = -1, bestV = 0.15
        for (k, tr) in open.enumerated() where !used.contains(k) { let v = iou(tr.dets.last!, d); if v > bestV { bestV = v; bestK = k } }
        let tr: Track
        if bestK >= 0 { tr = open[bestK]; used.insert(bestK) } else { tr = Track(); tracks.append(tr); open.append(tr); used.insert(open.count - 1) }
        tr.dets.append(d)
        let area = d.w * d.h
        if area > tr.bestArea {                                                   // keep the biggest view of this face for the thumbnail + identity
            let pad = 0.45, cx = d.x + d.w / 2, cy = d.y + d.h / 2, s = max(d.w * frameW, d.h * frameH) * (1 + pad)
            let r = CGRect(x: cx * frameW - s / 2, y: (1 - cy) * frameH - s / 2, width: s, height: s).intersection(CGRect(x: 0, y: 0, width: frameW, height: frameH))
            let up = CIImage(cvPixelBuffer: pb).oriented(orient), img = up.transformed(by: CGAffineTransform(translationX: -up.extent.minX, y: -up.extent.minY)).cropped(to: r)
            if let cg = ci.createCGImage(img, from: r) { tr.best = cg; tr.bestArea = area }
        }
    }
}
// drop flickers (under ~0.6 s of detections)
tracks = tracks.filter { Double($0.dets.count) >= max(3, sps * 0.6) }
for tr in tracks {
    guard let cg = tr.best else { continue }
    let req = VNGenerateImageFeaturePrintRequest()
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req]); tr.print = req.results?.first
}
// group tracks into people: similar look, or the same spot on screen at different times (a talking head that came back)
func dist(_ a: Track, _ b: Track) -> Float {
    var d: Float = 99; if let p = a.print, let q = b.print { try? p.computeDistance(&d, to: q) }; return d
}
func meanBox(_ tr: Track) -> Det {
    let n = Double(tr.dets.count); return Det(t: 0, x: tr.dets.map { $0.x }.reduce(0, +) / n, y: tr.dets.map { $0.y }.reduce(0, +) / n,
                                              w: tr.dets.map { $0.w }.reduce(0, +) / n, h: tr.dets.map { $0.h }.reduce(0, +) / n)
}
func overlapInTime(_ a: Track, _ b: Track) -> Bool { a.dets.first!.t <= b.dets.last!.t && b.dets.first!.t <= a.dets.last!.t }
var people: [[Track]] = []
for tr in tracks.sorted(by: { $0.dets.count > $1.dets.count }) {
    var home = -1
    for (k, grp) in people.enumerated() {
        if grp.contains(where: { overlapInTime($0, tr) }) { continue }            // two faces on screen at once are two people
        if grp.contains(where: { dist($0, tr) < 0.55 || iou(meanBox($0), meanBox(tr)) > 0.35 }) { home = k; break }
    }
    if home < 0 { people.append([tr]) } else { people[home].append(tr) }
}
var json: [String: Any] = ["video": src.path, "width": frameW, "height": frameH, "duration": duration, "sps": sps, "samples": samples]
var plist: [[String: Any]] = []
for (k, grp) in people.enumerated() {
    let id = "p\(k + 1)"; let dets = grp.flatMap { $0.dets }.sorted { $0.t < $1.t }
    if let best = grp.max(by: { $0.bestArea < $1.bestArea })?.best {
        let url = out.appendingPathComponent("faces/\(id).jpg")
        if let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.jpeg.identifier as CFString, 1, nil) {
            CGImageDestinationAddImage(dest, best, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary); CGImageDestinationFinalize(dest)
        }
    }
    plist.append(["id": id, "thumb": "faces/\(id).jpg", "detections": dets.count, "first": dets.first?.t ?? 0, "last": dets.last?.t ?? 0,
                  "share": Double(dets.count) / Double(max(1, samples)),
                  "boxes": dets.map { [round($0.t * 1000) / 1000, round($0.x * 10000) / 10000, round($0.y * 10000) / 10000, round($0.w * 10000) / 10000, round($0.h * 10000) / 10000] }])
}
json["people"] = plist.sorted { ($0["detections"] as! Int) > ($1["detections"] as! Int) }
let data = try JSONSerialization.data(withJSONObject: json, options: [])
try data.write(to: out.appendingPathComponent("faces_raw.json"))
print("faces: \(samples) frames sampled, \(tracks.count) tracks, \(people.count) people")
