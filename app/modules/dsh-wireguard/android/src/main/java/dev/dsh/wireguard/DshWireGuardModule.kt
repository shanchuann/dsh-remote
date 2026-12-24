package dev.dsh.wireguard

import android.app.Activity
import android.os.Handler
import android.os.Looper
import com.wireguard.android.backend.BackendException
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
import com.wireguard.crypto.KeyPair
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayInputStream

/**
 * DSH Remote's embedded WireGuard tunnel for Android.
 *
 * The phone generates its own Curve25519 key pair here; the private key is
 * handed to JS for SecureStore persistence and is never sent to the Host. The
 * official WireGuard tunnel library runs wireguard-go in-process behind our
 * VpnService, so users do not need to install or import anything into another app.
 */
class DshWireGuardModule : Module() {
  private var backend: GoBackend? = null
  @Volatile private var tunnel: ManagedTunnel? = null
  @Volatile private var phase = "down"
  @Volatile private var lastError: String? = null
  private var pendingPermission: Promise? = null

  private val appBackend: GoBackend
    get() = backend ?: GoBackend(requireNotNull(appContext.reactContext).applicationContext).also { backend = it }

  private fun snapshot() = mapOf("status" to phase, "active" to (phase == "up"), "error" to lastError)

  private fun publish(next: String, error: String? = null) {
    if (phase == next && lastError == error) return
    phase = next
    lastError = error
    runCatching { sendEvent("state", snapshot()) }
  }

  private fun messageOf(error: Throwable): String {
    if (error is BackendException) {
      return when (error.reason) {
        BackendException.Reason.VPN_NOT_AUTHORIZED -> "尚未允许系统 VPN 授权"
        BackendException.Reason.TUN_CREATION_ERROR -> "系统未能创建 VPN 网卡"
        BackendException.Reason.DNS_RESOLUTION_FAILURE -> "无法解析 WireGuard 服务器地址"
        else -> "VPN 启动失败（" + error.reason.name + "）"
      }
    }
    val text = error.message?.trim().orEmpty()
    return if (text.isNotEmpty()) text else "VPN 操作失败"
  }

  private inner class ManagedTunnel : Tunnel {
    override fun getName(): String = TUNNEL_NAME
    override fun onStateChange(newState: Tunnel.State) {
      if (tunnel !== this) return
      publish(if (newState == Tunnel.State.UP) "up" else "down")
    }
  }

  override fun definition() = ModuleDefinition {
    Name("DshWireGuard")
    Events("state")
    AsyncFunction("generateKeyPair") {
      val pair = KeyPair()
      mapOf("privateKey" to pair.privateKey.toBase64(), "publicKey" to pair.publicKey.toBase64())
    }
    AsyncFunction("status") { snapshot() }
    AsyncFunction("prepare") { promise: Promise ->
      val context = requireNotNull(appContext.reactContext).applicationContext
      val activity = appContext.currentActivity
      if (android.net.VpnService.prepare(context) == null) {
        promise.resolve(true)
        return@AsyncFunction
      }
      if (activity == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      pendingPermission?.resolve(false)
      pendingPermission = promise
      Handler(Looper.getMainLooper()).post {
        try {
          val intent = android.net.VpnService.prepare(activity)
          if (intent == null) {
            val waiting = pendingPermission
            pendingPermission = null
            waiting?.resolve(true)
          } else {
            activity.startActivityForResult(intent, REQUEST_VPN_PERMISSION)
          }
        } catch (error: Throwable) {
          val waiting = pendingPermission
          pendingPermission = null
          waiting?.resolve(false)
        }
      }
    }
    AsyncFunction("connect") { configText: String ->
      try {
        val config = Config.parse(ByteArrayInputStream(configText.toByteArray(Charsets.UTF_8)))
        tunnel?.let { previous -> runCatching { appBackend.setState(previous, Tunnel.State.DOWN, null) } }
        tunnel = null
        val next = ManagedTunnel()
        tunnel = next
        val newState = appBackend.setState(next, Tunnel.State.UP, config)
        check(newState == Tunnel.State.UP) { "系统未能启动 WireGuard 隧道" }
        publish("up")
        snapshot()
      } catch (error: Throwable) {
        if (tunnel is ManagedTunnel) tunnel = null
        val message = messageOf(error)
        publish("down", message)
        throw IllegalStateException(message, error)
      }
    }
    AsyncFunction("disconnect") {
      val current = tunnel
      tunnel = null
      if (current != null) runCatching { appBackend.setState(current, Tunnel.State.DOWN, null) }
      publish("down")
      snapshot()
    }
    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_VPN_PERMISSION) return@OnActivityResult
      val waiting = pendingPermission
      pendingPermission = null
      waiting?.resolve(payload.resultCode == Activity.RESULT_OK)
    }
    OnDestroy {
      val waiting = pendingPermission
      pendingPermission = null
      waiting?.resolve(false)
      val current = tunnel
      tunnel = null
      if (current != null) runCatching { appBackend.setState(current, Tunnel.State.DOWN, null) }
      phase = "down"
    }
  }

  private companion object {
    const val TUNNEL_NAME = "dshremote"
    const val REQUEST_VPN_PERMISSION = 57841
  }
}
