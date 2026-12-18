// sort_look.swift — what is in a picture or a sound, on this Mac only (Apple Vision + SoundAnalysis, free, no network).
// Used by sort-api.js ("Sort my footage", ported from AURAi's sort.ts) to decide each file's folder cheaply before any AI looks at it.
//
//   sort_look img <a.jpg> [<b.jpg> ...]   one JSON line per picture:
//     {"file","w","h","faces":[[area,cx,cy]],"humans":n,"labels":[[id,conf]],"text":"…","textArea":0..1,"luma":0..255,"dhash":"16 hex"}
//   sort_look snd <a.wav> [<b.wav> ...]   one JSON line per sound: {"file","labels":[[id,conf]]} (mean confidence over the clip)
//   sort_look thumb <src> <dst.jpg> ...   a 512 px upright JPEG of any picture (HEIC, RAW…): {"file","w","h","camera","comment","date","ok"}
//
// Build: swiftc -O tools/sort_look.swift -o .data/sort/bin/sort_look   (sort-api.js does this on first use)
import Foundation
import Vision
import CoreGraphics
import ImageIO
import SoundAnalysis
import AVFoundation

func emit(_ o: [String: Any]) {
  if let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) { print(s); fflush(stdout) }
}
func r3(_ x: Double) -> Double { (x * 1000).rounded() / 1000 }

/// grey pixels of the picture drawn small (w x h)
func grey(_ img: CGImage, _ w: Int, _ h: Int) -> [UInt8] {
  var px = [UInt8](repeating: 0, count: w * h)
  let ok = px.withUnsafeMutableBytes { buf -> Bool in
    guard let ctx = CGContext(data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w,
                              space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
    ctx.interpolationQuality = .medium
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    return true
  }
  return ok ? px : []
}
/// 64-bit difference hash: near-identical pictures land a few bits apart
func dhash(_ img: CGImage) -> String {
  let g = grey(img, 9, 8); if g.isEmpty { return "" }
  var v: UInt64 = 0
  for y in 0..<8 { for x in 0..<8 { v <<= 1; if g[y * 9 + x] > g[y * 9 + x + 1] { v |= 1 } } }
  return String(format: "%016llx", v)
}

func lookImage(_ path: String) {
  let url = URL(fileURLWithPath: path)
  guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
        let img = CGImageSourceCreateImageAtIndex(src, 0, [kCGImageSourceShouldCache: false] as CFDictionary) else {
    emit(["file": path, "error": "unreadable"]); return
  }
  let faces = VNDetectFaceRectanglesRequest()
  let humans = VNDetectHumanRectanglesRequest()
  let classify = VNClassifyImageRequest()
  let text = VNRecognizeTextRequest(); text.recognitionLevel = .fast; text.usesLanguageCorrection = false
  let h = VNImageRequestHandler(cgImage: img, options: [:])
  try? h.perform([faces, humans, classify, text])
  var o: [String: Any] = ["file": path, "w": img.width, "h": img.height]
  o["faces"] = (faces.results ?? []).map { f -> [Double] in
    let b = f.boundingBox; return [r3(Double(b.width * b.height)), r3(Double(b.midX)), r3(Double(1 - b.midY))]
  }
  o["humans"] = (humans.results ?? []).filter { $0.confidence > 0.5 }.count
  o["labels"] = (classify.results ?? []).filter { $0.confidence > 0.08 }.prefix(12).map { [$0.identifier, r3(Double($0.confidence))] as [Any] }
  var words: [String] = [], area = 0.0
  for t in text.results ?? [] {
    guard let c = t.topCandidates(1).first, c.confidence > 0.3 else { continue }
    words.append(c.string); area += Double(t.boundingBox.width * t.boundingBox.height)
  }
  o["text"] = String(words.joined(separator: " | ").prefix(400))
  o["textArea"] = r3(min(1, area))
  let g = grey(img, 32, 32)
  o["luma"] = g.isEmpty ? 0 : Int(g.reduce(0) { $0 + Int($1) } / g.count)
  o["dhash"] = dhash(img)
  emit(o)
}

final class Collect: NSObject, SNResultsObserving {
  var sum: [String: Double] = [:], n = 0
  func request(_ request: SNRequest, didProduce result: SNResult) {
    guard let r = result as? SNClassificationResult else { return }
    n += 1
    for c in r.classifications { sum[c.identifier, default: 0] += c.confidence }
  }
}

func lookSound(_ path: String) {
  let url = URL(fileURLWithPath: path)
  do {
    let req = try SNClassifySoundRequest(classifierIdentifier: .version1)
    let an = try SNAudioFileAnalyzer(url: url)
    let c = Collect()
    try an.add(req, withObserver: c)
    an.analyze()
    let top = c.sum.map { ($0.key, $0.value / Double(max(1, c.n))) }.sorted { $0.1 > $1.1 }.prefix(8)
    emit(["file": path, "labels": top.map { [$0.0, r3($0.1)] as [Any] }])
  } catch {
    emit(["file": path, "error": "\(error.localizedDescription)"])
  }
}

/// a small upright JPEG of any picture macOS can read (HEIC, RAW, PNG…) + what the file says about itself
func thumb(_ src: String, _ dst: String) {
  guard let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: src) as CFURL, nil) else { emit(["file": src, "error": "unreadable"]); return }
  let props = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [CFString: Any] ?? [:]
  var w = props[kCGImagePropertyPixelWidth] as? Int ?? 0, h = props[kCGImagePropertyPixelHeight] as? Int ?? 0
  if let o = props[kCGImagePropertyOrientation] as? Int, o >= 5 { swap(&w, &h) }
  let exif = props[kCGImagePropertyExifDictionary] as? [CFString: Any] ?? [:]
  let tiff = props[kCGImagePropertyTIFFDictionary] as? [CFString: Any] ?? [:]
  var o: [String: Any] = ["file": src, "w": w, "h": h,
    "camera": (tiff[kCGImagePropertyTIFFModel] as? String ?? "").trimmingCharacters(in: .whitespaces),
    "comment": exif[kCGImagePropertyExifUserComment] as? String ?? "",
    "date": exif[kCGImagePropertyExifDateTimeOriginal] as? String ?? ""]
  let opt: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
                              kCGImageSourceThumbnailMaxPixelSize: 512]
  if let t = CGImageSourceCreateThumbnailAtIndex(s, 0, opt as CFDictionary),
     let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: dst) as CFURL, "public.jpeg" as CFString, 1, nil) {
    CGImageDestinationAddImage(d, t, [kCGImageDestinationLossyCompressionQuality: 0.78] as CFDictionary)
    o["ok"] = CGImageDestinationFinalize(d)
  } else { o["ok"] = false }
  emit(o)
}

let args = Array(CommandLine.arguments.dropFirst())
guard let mode = args.first else { FileHandle.standardError.write("sort_look img|snd|thumb <files…>\n".data(using: .utf8)!); exit(2) }
if mode == "thumb" {
  // sort_look thumb <src> <dst.jpg> [<src> <dst.jpg> …]
  var i = 1
  while i + 1 < args.count { let a = args[i], b = args[i + 1]; autoreleasepool { thumb(a, b) }; i += 2 }
  exit(0)
}
for p in args.dropFirst() {
  autoreleasepool { if mode == "snd" { lookSound(p) } else { lookImage(p) } }
}
