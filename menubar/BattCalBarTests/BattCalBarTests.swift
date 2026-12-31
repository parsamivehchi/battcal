import XCTest
@testable import BattCalBar

@MainActor
final class BattCalBarTests: XCTestCase {
    func testBatteryGlyphThresholds() {
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 0), "battery.0percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 12), "battery.0percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 13), "battery.25percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 37), "battery.25percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 38), "battery.50percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 62), "battery.50percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 63), "battery.75percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 87), "battery.75percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 88), "battery.100percent")
        XCTAssertEqual(BattCalModel.batteryGlyph(for: 100), "battery.100percent")
    }

    func testLabelStyleTitles() {
        XCTAssertEqual(LabelStyle.iconOnly.title, "Icon only")
        XCTAssertEqual(LabelStyle.live.title, "Watts + time")
        XCTAssertEqual(LabelStyle.eta.title, "Time left")
        XCTAssertEqual(LabelStyle.power.title, "Watts")
        XCTAssertEqual(LabelStyle.health.title, "True health")
        XCTAssertEqual(LabelStyle.allCases.count, 5)
    }

    func testTelemetryPointParsesEngineTimestamp() {
        let point = TelemetryPoint(ts: "2026-12-31T03:19:00", pct: 62)
        // Parser uses en_US_POSIX without a timezone, so it follows the local zone.
        let local = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: point.date)
        XCTAssertEqual(local.year, 2026)
        XCTAssertEqual(local.month, 12)
        XCTAssertEqual(local.day, 31)
        XCTAssertEqual(local.hour, 3)
        XCTAssertEqual(local.minute, 19)
        XCTAssertEqual(local.second, 0)
        XCTAssertEqual(point.pct, 62)
        XCTAssertEqual(point.id, "2026-12-31T03:19:00")
    }

    func testTelemetryPointInvalidTimestampFallsBack() {
        let point = TelemetryPoint(ts: "not-a-date", pct: 10)
        XCTAssertEqual(point.date, .distantPast)
    }
}
