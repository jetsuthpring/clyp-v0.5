// person_mask <in.jpg|png> <out.png>
// Cuts the person out of a still with Apple Vision's person segmentation (built into macOS, nothing to install):
// writes a PNG of the person on a transparent background. The Studio uses it so B-roll / graphic option previews show the
// graphic BEHIND the creator, the way depth and cut-out styles render it.
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
guard a.count == 3, let src = CIImage(contentsOf: URL(fileURLWithPath: a[1])) else { FileHandle.standardError.write("usage: person_mask <in> <out.png>\n".data(using: .utf8)!); exit(2) }
let req = VNGeneratePersonSegmentationRequest(); req.qualityLevel = .accurate; req.outputPixelFormat = kCVPixelFormatType_OneComponent8
try VNImageRequestHandler(ciImage: src, options: [:]).perform([req])
guard let mb = req.results?.first?.pixelBuffer else { FileHandle.standardError.write("no person found\n".data(using: .utf8)!); exit(1) }
var mask = CIImage(cvPixelBuffer: mb)
mask = mask.transformed(by: CGAffineTransform(scaleX: src.extent.width / mask.extent.width, y: src.extent.height / mask.extent.height))
mask = mask.applyingFilter("CIGaussianBlur", parameters: ["inputRadius": 1.2]).cropped(to: src.extent)
let clear = CIImage(color: .clear).cropped(to: src.extent)
let out = src.applyingFilter("CIBlendWithMask", parameters: ["inputBackgroundImage": clear, "inputMaskImage": mask])
let ctx = CIContext()
guard let cg = ctx.createCGImage(out, from: src.extent, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!),
      let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, UTType.png.identifier as CFString, 1, nil) else { exit(1) }
CGImageDestinationAddImage(dest, cg, nil); CGImageDestinationFinalize(dest)
