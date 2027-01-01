// Face landmarks and body joints of generated figures, with Apple Vision.
// swiftc -O marks.swift -o marks && ./marks a.png b.png > marks.json
// Coordinates are pixels from the top left.
import Foundation
import Vision
import AppKit

var out: [String: Any] = [:]
for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
    let W = CGFloat(cg.width), H = CGFloat(cg.height), size = CGSize(width: W, height: H)
    let h = VNImageRequestHandler(cgImage: cg, options: [:])
    let body = VNDetectHumanBodyPoseRequest(), face = VNDetectFaceLandmarksRequest()
    try? h.perform([body]); try? h.perform([face])
    var d: [String: Any] = [:]
    if let b = body.results?.first, let pts = try? b.recognizedPoints(.all) {
        var r: [String: [Double]] = [:]
        for (k, p) in pts where p.confidence > 0.05 { r[k.rawValue.rawValue] = [Double(p.location.x * W), Double((1 - p.location.y) * H), Double(p.confidence)] }
        d["body"] = r
    }
    if let f = face.results?.max(by: { $0.boundingBox.width < $1.boundingBox.width }), let l = f.landmarks {
        var r: [String: Any] = [:]
        let regions: [(String, VNFaceLandmarkRegion2D?)] = [("contour", l.faceContour), ("eyeL", l.leftEye), ("eyeR", l.rightEye), ("browL", l.leftEyebrow), ("browR", l.rightEyebrow),
            ("nose", l.nose), ("crest", l.noseCrest), ("median", l.medianLine), ("lips", l.outerLips), ("mouth", l.innerLips)]
        for (n, g) in regions { if let g = g { r[n] = g.pointsInImage(imageSize: size).map { [Double($0.x), Double(H - $0.y)] } } }
        let b = f.boundingBox
        r["box"] = [Double(b.minX * W), Double((1 - b.maxY) * H), Double(b.maxX * W), Double((1 - b.minY) * H)]
        r["yaw"] = f.yaw?.doubleValue ?? 0
        d["face"] = r
    }
    out[(path as NSString).lastPathComponent] = d
}
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out))
