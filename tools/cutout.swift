// Cuts the main subject out of a product photo with the Vision framework (no model download), writing a
// transparent PNG cropped to the subject, plus an optional JPEG of it on a light background for reviewing.
// Usage: cutout <in> <out.png> [preview.jpg]. Prints JSON: {"ok":true,"coverage":0.42,…} or {"ok":false,"error":"…"}.
import AppKit
import CoreImage
import Foundation
import Vision

func done(_ obj: [String: Any], code: Int32 = 0) -> Never {
  let data = try! JSONSerialization.data(withJSONObject: obj)
  FileHandle.standardOutput.write(data)
  exit(code)
}

let args = CommandLine.arguments
guard args.count == 3 || args.count == 4 else { done(["ok": false, "error": "usage: cutout <in> <out.png> [preview.jpg]"], code: 2) }
guard let image = CIImage(contentsOf: URL(fileURLWithPath: args[1])) else { done(["ok": false, "error": "không đọc được ảnh"], code: 1) }

let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(ciImage: image)
do { try handler.perform([request]) } catch { done(["ok": false, "error": error.localizedDescription], code: 1) }
guard let result = request.results?.first, !result.allInstances.isEmpty else { done(["ok": false, "error": "không tìm thấy vật thể"]) }

do {
  let mask = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
  let maskImage = CIImage(cvPixelBuffer: mask)
  let cut = image.applyingFilter("CIBlendWithMask", parameters: [kCIInputMaskImageKey: maskImage, kCIInputBackgroundImageKey: CIImage.empty()])
  let ctx = CIContext()
  // Crop to the opaque area plus a small margin, so every product sits the same way on the slide.
  let extent = image.extent
  guard let cg = ctx.createCGImage(cut, from: extent) else { done(["ok": false, "error": "không dựng được ảnh"], code: 1) }
  let w = cg.width, h = cg.height
  var px = [UInt8](repeating: 0, count: w * h * 4)
  let space = CGColorSpaceCreateDeviceRGB()
  let bmp = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  bmp.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
  var minX = w, minY = h, maxX = -1, maxY = -1, opaque = 0
  for y in 0..<h { for x in 0..<w where px[(y * w + x) * 4 + 3] > 24 {
    opaque += 1; minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
  } }
  guard maxX >= 0 else { done(["ok": false, "error": "ảnh tách ra trống"]) }
  let pad = Int(Double(max(maxX - minX, maxY - minY)) * 0.04)
  let rect = CGRect(x: max(0, minX - pad), y: max(0, minY - pad), width: min(w, maxX + pad + 1) - max(0, minX - pad), height: min(h, maxY + pad + 1) - max(0, minY - pad))
  guard let cropped = bmp.makeImage()?.cropping(to: rect) else { done(["ok": false, "error": "không cắt được ảnh"], code: 1) }
  let rep = NSBitmapImageRep(cgImage: cropped)
  guard let png = rep.representation(using: .png, properties: [:]) else { done(["ok": false, "error": "không ghi được PNG"], code: 1) }
  try png.write(to: URL(fileURLWithPath: args[2]))
  if args.count == 4 {
    let cw = cropped.width, ch = cropped.height
    let flat = CGContext(data: nil, width: cw, height: ch, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    flat.setFillColor(CGColor(red: 0.94, green: 0.94, blue: 0.94, alpha: 1))
    flat.fill(CGRect(x: 0, y: 0, width: cw, height: ch))
    flat.draw(cropped, in: CGRect(x: 0, y: 0, width: cw, height: ch))
    if let jpg = NSBitmapImageRep(cgImage: flat.makeImage()!).representation(using: .jpeg, properties: [.compressionFactor: 0.8]) {
      try jpg.write(to: URL(fileURLWithPath: args[3]))
    }
  }
  done(["ok": true, "coverage": Double(opaque) / Double(w * h), "instances": result.allInstances.count, "width": rect.width, "height": rect.height])
} catch {
  done(["ok": false, "error": error.localizedDescription], code: 1)
}
