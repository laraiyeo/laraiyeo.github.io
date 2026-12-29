package expo.modules.gameservices

import com.google.android.gms.games.PlayGames
import com.google.android.gms.games.achievement.Achievement
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** Something to report: an achievement earned, or how many steps of it are done. */
class AchievementReport : Record {
  @Field
  val id: String = ""

  @Field
  val done: Boolean = false

  @Field
  val steps: Int = 0
}

/** A score for one leaderboard. */
class ScoreReport : Record {
  @Field
  val id: String = ""

  @Field
  val value: Double = 0.0
}

/** Google Play Games: sign-in, achievements, leaderboards (used by src/services/gameServices.js). */
class GameServicesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GameServices")

    // (Game Center's; Play Games has no such message)
    Events("onPlayer")

    Function("isAvailable") {
      GameServicesPackage.started
    }

    // `ask`: the player tapped the button, so Google's own page may be shown.
    AsyncFunction("signIn") { ask: Boolean, promise: Promise ->
      val activity = appContext.throwingActivity
      val client = PlayGames.getGamesSignInClient(activity)
      val answer = if (ask) client.signIn() else client.isAuthenticated()
      answer.addOnCompleteListener { task ->
        if (!task.isSuccessful || !task.result.isAuthenticated) {
          promise.resolve(mapOf("signedIn" to false, "reason" to "cancelled"))
          return@addOnCompleteListener
        }
        PlayGames.getPlayersClient(activity).currentPlayer.addOnCompleteListener { found ->
          val player = if (found.isSuccessful) found.result else null
          promise.resolve(mapOf("signedIn" to true, "id" to player?.playerId, "name" to player?.displayName))
        }
      }
    }.runOnQueue(Queues.MAIN)

    // Every achievement of the game: Google's id, its name, and how far this player is
    AsyncFunction("loadAchievements") { promise: Promise ->
      PlayGames.getAchievementsClient(appContext.throwingActivity).load(true).addOnCompleteListener { task ->
        val buffer = if (task.isSuccessful) task.result.get() else null
        if (buffer == null) {
          promise.reject("ERR_PLAY_GAMES", "The achievements couldn't be read", task.exception)
          return@addOnCompleteListener
        }
        val list = buffer.map {
          val counted = it.type == Achievement.TYPE_INCREMENTAL
          mapOf(
            "id" to it.achievementId,
            "name" to it.name,
            "unlocked" to (it.state == Achievement.STATE_UNLOCKED),
            "steps" to if (counted) it.totalSteps else 0
          )
        }
        buffer.release()
        promise.resolve(list)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("loadLeaderboards") { promise: Promise ->
      PlayGames.getLeaderboardsClient(appContext.throwingActivity).loadLeaderboardMetadata(true).addOnCompleteListener { task ->
        val buffer = if (task.isSuccessful) task.result.get() else null
        if (buffer == null) {
          promise.reject("ERR_PLAY_GAMES", "The leaderboards couldn't be read", task.exception)
          return@addOnCompleteListener
        }
        val list = buffer.map { mapOf("id" to it.leaderboardId, "name" to it.displayName) }
        buffer.release()
        promise.resolve(list)
      }
    }.runOnQueue(Queues.MAIN)

    // The ids Google has taken. One it doesn't know doesn't hold the others up.
    AsyncFunction("reportAchievements") { reports: List<AchievementReport>, promise: Promise ->
      val client = PlayGames.getAchievementsClient(appContext.throwingActivity)
      eachOfThem(
        reports.map {
          it.id to if (it.steps > 0) client.setStepsImmediate(it.id, it.steps) else client.unlockImmediate(it.id)
        },
        promise
      )
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("submitScores") { scores: List<ScoreReport>, promise: Promise ->
      val client = PlayGames.getLeaderboardsClient(appContext.throwingActivity)
      eachOfThem(scores.map { it.id to client.submitScoreImmediate(it.id, it.value.toLong()) }, promise)
    }.runOnQueue(Queues.MAIN)

    // Google's own page for this game: "achievements" or "leaderboards"
    AsyncFunction("show") { page: String, promise: Promise ->
      val activity = appContext.throwingActivity
      val intent = if (page == "leaderboards") {
        PlayGames.getLeaderboardsClient(activity).allLeaderboardsIntent
      } else {
        PlayGames.getAchievementsClient(activity).achievementsIntent
      }
      intent.addOnSuccessListener {
        // (Google wants to be started for a result: that is how it knows which game is asking)
        activity.startActivityForResult(it, SHOW_REQUEST)
        promise.resolve(null)
      }.addOnFailureListener {
        promise.reject("ERR_PLAY_GAMES", it.message ?: "The page couldn't be opened", it)
      }
    }.runOnQueue(Queues.MAIN)
  }

  /** Waits for all of them; resolves with the ids that went well. */
  private fun eachOfThem(jobs: List<Pair<String, Task<*>>>, promise: Promise) {
    Tasks.whenAllComplete(jobs.map { it.second }).addOnCompleteListener {
      promise.resolve(jobs.filter { it.second.isSuccessful }.map { it.first })
    }
  }

  companion object {
    private const val SHOW_REQUEST = 9014
  }
}
