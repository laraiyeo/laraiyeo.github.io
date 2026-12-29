import ExpoModulesCore
import GameKit

/// Something to report: how far one achievement is.
internal struct AchievementReport: Record {
  @Field var id: String = ""
  @Field var percent: Double = 0
  @Field var banner: Bool = true
}

/// A score for one leaderboard.
internal struct ScoreReport: Record {
  @Field var id: String = ""
  @Field var value: Int = 0
}

/// Game Center: sign-in, achievements, leaderboards (used by src/services/gameServices.js).
public class GameServicesModule: Module {
  // All of these are only touched on the main queue
  private var watching = false
  private var answered = false
  private var signInPage: UIViewController?
  private var waiting: [Promise] = []

  public func definition() -> ModuleDefinition {
    Name("GameServices")

    Events("onPlayer")

    Function("isAvailable") { () -> Bool in
      return true
    }

    // `ask`: the player tapped the button, so Game Center's own page may be shown.
    AsyncFunction("signIn") { (ask: Bool, promise: Promise) in
      self.signIn(ask: ask, promise: promise)
    }
    .runOnQueue(.main)

    AsyncFunction("loadAchievements") { (promise: Promise) in
      GKAchievement.loadAchievements { achievements, error in
        if let error {
          promise.reject("ERR_GAME_CENTER", error.localizedDescription)
          return
        }
        let list: [[String: Any]] = (achievements ?? []).map { ["id": $0.identifier, "unlocked": $0.isCompleted] }
        promise.resolve(list)
      }
    }
    .runOnQueue(.main)

    // The ids Game Center has taken. One it doesn't know doesn't hold the others up.
    AsyncFunction("reportAchievements") { (reports: [AchievementReport], promise: Promise) in
      let achievements = reports.map { report -> GKAchievement in
        let achievement = GKAchievement(identifier: report.id)
        achievement.percentComplete = report.percent
        achievement.showsCompletionBanner = report.banner
        return achievement
      }
      GKAchievement.report(achievements) { error in
        if error == nil {
          promise.resolve(reports.map { $0.id })
          return
        }
        self.eachOfThem(achievements.map { achievement in
          (achievement.identifier, { done in GKAchievement.report([achievement], withCompletionHandler: done) })
        }, promise: promise)
      }
    }
    .runOnQueue(.main)

    AsyncFunction("submitScores") { (scores: [ScoreReport], promise: Promise) in
      self.eachOfThem(scores.map { score in
        (score.id, { done in
          GKLeaderboard.submitScore(score.value, context: 0, player: GKLocalPlayer.local, leaderboardIDs: [score.id], completionHandler: done)
        })
      }, promise: promise)
    }
    .runOnQueue(.main)

    // Game Center's own page for this game: "achievements" or "leaderboards"
    AsyncFunction("show") { (page: String, promise: Promise) in
      guard GKLocalPlayer.local.isAuthenticated else {
        promise.reject("ERR_GAME_CENTER", "Not signed in")
        return
      }
      GKAccessPoint.shared.trigger(state: page == "leaderboards" ? .leaderboards : .achievements) {}
      promise.resolve(nil)
    }
    .runOnQueue(.main)
  }

  private func player(reason: String? = nil) -> [String: Any?] {
    let local = GKLocalPlayer.local
    return [
      "signedIn": local.isAuthenticated,
      "id": local.isAuthenticated ? local.gamePlayerID : nil,
      "name": local.isAuthenticated ? local.displayName : nil,
      "reason": reason
    ]
  }

  private func signIn(ask: Bool, promise: Promise) {
    if GKLocalPlayer.local.isAuthenticated {
      promise.resolve(player())
      return
    }
    if watching && answered {
      if ask, let page = signInPage {
        waiting.append(promise)
        present(page)
      } else {
        // Game Center only offers its page once: after "Cancel" the way in is the Settings app
        promise.resolve(player(reason: signInPage == nil ? "settings" : "later"))
      }
      return
    }
    waiting.append(promise)
    if watching {
      return
    }
    watching = true
    // Called now, after the player is done with the page, and whenever somebody signs in or out later
    GKLocalPlayer.local.authenticateHandler = { [weak self] page, _ in
      DispatchQueue.main.async {
        self?.answer(page: page, ask: ask)
      }
    }
  }

  private func answer(page: UIViewController?, ask: Bool) {
    let first = !answered
    answered = true
    signInPage = page
    if let page, first, ask {
      present(page)
      return
    }
    let state = player(reason: page == nil ? "settings" : "later")
    let promises = waiting
    waiting = []
    promises.forEach { $0.resolve(state) }
    if promises.isEmpty {
      sendEvent("onPlayer", state)
    }
  }

  private func present(_ page: UIViewController) {
    guard let top = appContext?.utilities?.currentViewController() else {
      let promises = waiting
      waiting = []
      promises.forEach { $0.resolve(player(reason: "later")) }
      return
    }
    signInPage = nil
    top.present(page, animated: true)
  }

  /// Runs each of them; resolves with the ids that went well.
  private func eachOfThem(_ jobs: [(String, (@escaping (Error?) -> Void) -> Void)], promise: Promise) {
    let group = DispatchGroup()
    let lock = NSLock()
    var taken: [String] = []
    for (id, run) in jobs {
      group.enter()
      run { error in
        if error == nil {
          lock.lock()
          taken.append(id)
          lock.unlock()
        }
        group.leave()
      }
    }
    group.notify(queue: .main) {
      promise.resolve(taken)
    }
  }
}
