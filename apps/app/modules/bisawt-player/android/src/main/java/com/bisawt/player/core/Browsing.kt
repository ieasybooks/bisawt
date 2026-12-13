package com.bisawt.player.core

/**
 * Whether an app connected to the player's media session may browse its library: the car's lists, which hold the
 * listener's Recent, with places, and favourites. Android Auto, Android Automotive and the player's own notification
 * may, as may an app Android trusts with every app's media (Media3's ControllerInfo.isTrusted): the system's own, this
 * app, and an app that holds MEDIA_CONTENT_CONTROL, as Google's assistant does, or reads the phone's notifications, as
 * a watch's app does. Any other app shows and controls what plays, as it does any media app's, and browses nothing, as
 * in Google's own media app (UAMP).
 */
fun browses(trusted: Boolean, notification: Boolean, car: Boolean) = trusted || notification || car
