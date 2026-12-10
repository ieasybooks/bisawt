package com.bisawt.player

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities

/** Whether the phone is online, and whether its connection is metered. */
internal class Connection(context: Context, private val changed: (Kind) -> Unit) {
  /** Named as the screens take it. */
  enum class Kind(val value: String) {
    Offline("offline"),
    Wifi("wifi"),
    Cellular("cellular"),
  }

  private val manager = context.getSystemService(ConnectivityManager::class.java)

  @Volatile
  var kind = kind(manager.getNetworkCapabilities(manager.activeNetwork))
    private set

  init {
    manager.registerDefaultNetworkCallback(
      object : ConnectivityManager.NetworkCallback() {
        override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) = update(kind(capabilities))

        override fun onLost(network: Network) = update(kind(null))
      }
    )
  }

  private fun update(next: Kind) {
    if (next == kind) return
    kind = next
    changed(next)
  }

  // Downloads wait for an unmetered network on Wi-Fi, so Ethernet counts, and a metered hotspot doesn't.
  private fun kind(capabilities: NetworkCapabilities?) =
    when {
      capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) != true -> Kind.Offline
      capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) -> Kind.Wifi
      else -> Kind.Cellular
    }
}
