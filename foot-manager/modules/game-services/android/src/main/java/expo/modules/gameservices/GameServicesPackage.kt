package expo.modules.gameservices

import android.app.Application
import android.content.Context
import android.content.pm.PackageManager
import android.util.Log
import com.google.android.gms.games.PlayGamesSdk
import expo.modules.core.interfaces.ApplicationLifecycleListener
import expo.modules.core.interfaces.Package

/** Starts Google Play Games with the app, when the build has a project id (plugins/withGameServices.js). */
class GameServicesPackage : Package {
  override fun createApplicationLifecycleListeners(context: Context): List<ApplicationLifecycleListener> =
    listOf(object : ApplicationLifecycleListener {
      override fun onCreate(application: Application) {
        if (!hasProjectId(application)) return
        try {
          PlayGamesSdk.initialize(application)
          started = true
        } catch (e: Exception) {
          Log.w("GameServices", "Google Play Games didn't start", e)
        }
      }
    })

  companion object {
    @Volatile
    var started = false
      private set

    private fun hasProjectId(context: Context): Boolean = try {
      val info = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
      !info.metaData?.getString("com.google.android.gms.games.APP_ID").isNullOrBlank()
    } catch (e: Exception) {
      false
    }
  }
}
