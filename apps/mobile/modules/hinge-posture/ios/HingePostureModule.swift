import ExpoModulesCore
import UIKit

public class HingePostureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HingePosture")

    View(HingePostureView.self) {
      Events("onHingeChange")
    }
  }
}

/// Observes the hinge of the window it is in and reports its posture and angle (radians) on each
/// change. Without a hinge, or before iOS 27.1, it reports nothing and JS keeps "open".
class HingePostureView: ExpoView {
  let onHingeChange = EventDispatcher()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    if #available(iOS 27.1, *) {
      addInteraction(UIHingeInteraction { [weak self] _, update in
        self?.report(update.hinge)
      })
    }
  }

  @available(iOS 27.1, *)
  private func report(_ hinge: UIHinge?) {
    guard let hinge else {
      onHingeChange(["posture": "open", "angle": Double.pi])
      return
    }
    let posture: String
    switch hinge.status {
    case .closed: posture = "closed"
    case .partiallyOpen: posture = "halfOpen"
    default: posture = "open"
    }
    onHingeChange(["posture": posture, "angle": Double(hinge.angle)])
  }
}
