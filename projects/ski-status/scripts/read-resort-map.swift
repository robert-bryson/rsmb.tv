// Offline candidate labels for the ski map audit. Pass rendered pages, never whole archives.
// Each JSON file is scratch data. Its label centers are in page pixels, with the origin at top left.
import Foundation
import ImageIO
import Vision

struct Label: Codable {
    let text: String
    let angle: Int
    let x, y: Int
    let confidence: Float
}

func offsets(_ span: Int, _ size: Int) -> [Int] {
    let n = Int(ceil(Double(span - size) / 800))
    return n > 0 ? (0...n).map { $0 * (span - size) / n } : [0]
}

func readPage(_ file: String, horizontal: Bool) throws {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: file) as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { throw CocoaError(.fileReadCorruptFile) }
    let size = min(1100, image.width, image.height)
    let side = Int(ceil(Double(size) * sqrt(2.0) / 2)) * 2
    var labels = [Label]()
    for top in offsets(image.height, size) {
        for left in offsets(image.width, size) {
            guard let tile = image.cropping(to: CGRect(x: left, y: top, width: size, height: size)) else { continue }
            for angle in stride(from: horizontal ? 0 : -80, through: horizontal ? 0 : 80, by: 20) {
                try autoreleasepool {
                    let theta = Double(angle) * .pi / 180
                    var crop = tile
                    if angle != 0 {
                        guard let context = CGContext(data: nil, width: side, height: side, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
                            else { throw CocoaError(.fileReadUnknown) }
                        context.setFillColor(gray: 1, alpha: 1)
                        context.fill(CGRect(x: 0, y: 0, width: side, height: side))
                        context.translateBy(x: CGFloat(side / 2), y: CGFloat(side / 2))
                        context.rotate(by: theta)
                        context.interpolationQuality = .high
                        context.draw(tile, in: CGRect(x: -CGFloat(size)/2, y: -CGFloat(size)/2, width: CGFloat(size), height: CGFloat(size)))
                        guard let rotated = context.makeImage() else { throw CocoaError(.fileReadUnknown) }
                        crop = rotated
                    }
                    let req = VNRecognizeTextRequest()
                    req.recognitionLevel = .accurate
                    req.usesLanguageCorrection = false
                    req.recognitionLanguages = ["en-US"]
                    req.minimumTextHeight = 0.001
                    req.preferBackgroundProcessing = true
                    try VNImageRequestHandler(cgImage: crop).perform([req])
                    for observation in req.results ?? [] {
                        guard let match = observation.topCandidates(1).first else { continue }
                        let x = (observation.boundingBox.midX - 0.5) * Double(crop.width)
                        let y = (observation.boundingBox.midY - 0.5) * Double(crop.height)
                        let px = x * cos(theta) + y * sin(theta) + Double(size)/2
                        let py = -x * sin(theta) + y * cos(theta) + Double(size)/2
                        labels.append(Label(text: match.string, angle: angle, x: left + Int(px.rounded()),
                                            y: top + size - Int(py.rounded()), confidence: match.confidence))
                    }
                }
            }
        }
    }
    try JSONEncoder().encode(labels).write(to: URL(fileURLWithPath: file + ".json"), options: .atomic)
    print(file, labels.count)
}

// Facility directories usually have horizontal type, even on oblique panoramas.
let horizontal = CommandLine.arguments.dropFirst().first == "--horizontal"
for file in CommandLine.arguments.dropFirst(horizontal ? 2 : 1) { try readPage(file, horizontal: horizontal) }
