// Body joints of one generated figure, with Apple Vision.
// swiftc -O pose.swift -o pose && ./pose a.png b.png > pose.json
// Coordinates are pixels from the top left; joints carry a confidence.
import Foundation
import Vision
import AppKit

var out: [String: Any] = [:]
for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
    let W = CGFloat(cg.width), H = CGFloat(cg.height)
    let h = VNImageRequestHandler(cgImage: cg, options: [:])
    let body = VNDetectHumanBodyPoseRequest()
    try? h.perform([body])
    func conv<K: Hashable & RawRepresentable>(_ pts: [K: VNRecognizedPoint]) -> [String: [Double]] where K.RawValue == VNRecognizedPointKey {
        var r: [String: [Double]] = [:]
        for (k, p) in pts where p.confidence > 0.05 { r[k.rawValue.rawValue] = [Double(p.location.x * W), Double((1 - p.location.y) * H), Double(p.confidence)] }
        return r
    }
    var d: [String: Any] = [:]
    if let b = body.results?.first, let pts = try? b.recognizedPoints(.all) { d["body"] = conv(pts) }
    out[(path as NSString).lastPathComponent] = d
}
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out))
