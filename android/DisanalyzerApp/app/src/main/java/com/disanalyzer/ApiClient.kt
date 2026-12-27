package com.disanalyzer

import android.content.Context
import android.content.SharedPreferences
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

object ApiClient {

    // Change this to your deployed backend URL
    const val BASE_URL = "http://10.0.2.2:5000" // Android emulator localhost

    private const val PREFS_NAME = "disanalyzer_prefs"
    private const val KEY_ACCESS_TOKEN = "access_token"
    private const val KEY_DEVICE_TOKEN = "device_token"

    private fun getPrefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    fun saveAccessToken(context: Context, token: String) {
        getPrefs(context).edit().putString(KEY_ACCESS_TOKEN, token).apply()
    }

    fun getAccessToken(context: Context): String? {
        return getPrefs(context).getString(KEY_ACCESS_TOKEN, null)
    }

    fun saveDeviceToken(context: Context, token: String) {
        getPrefs(context).edit().putString(KEY_DEVICE_TOKEN, token).apply()
    }

    /** Send FCM device token to backend */
    fun sendDeviceToken(token: String) {
        thread {
            try {
                val url = URL("${BASE_URL}/api/auth/device-token")
                val conn = url.openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                val accessToken = getPrefs(AppContextHolder.context).getString(KEY_ACCESS_TOKEN, null)
                if (accessToken != null) {
                    conn.setRequestProperty("Authorization", "Bearer $accessToken")
                }
                val body = "{\"deviceToken\":\"$token\"}"
                val os = conn.outputStream
                os.write(body.toByteArray(StandardCharsets.UTF_8))
                os.flush()
                os.close()
                val responseCode = conn.responseCode
                val inputStream = if (responseCode >= 400) conn.errorStream else conn.inputStream
                if (inputStream != null) {
                    inputStream.bufferedReader().use { it.readText() }
                    inputStream.close()
                }
                conn.disconnect()
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    /** Generic POST with JSON body */
    fun post(urlString: String, body: Map<String, Any?>) {
        thread {
            try {
                val url = URL(urlString)
                val conn = url.openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                val accessToken = getPrefs(AppContextHolder.context).getString(KEY_ACCESS_TOKEN, null)
                if (accessToken != null) {
                    conn.setRequestProperty("Authorization", "Bearer $accessToken")
                }
                val gson = com.google.gson.Gson()
                val json = gson.toJson(body)
                val os = conn.outputStream
                os.write(json.toByteArray(StandardCharsets.UTF_8))
                os.flush()
                os.close()
                val responseCode = conn.responseCode
                val inputStream = if (responseCode >= 400) conn.errorStream else conn.inputStream
                if (inputStream != null) {
                    inputStream.bufferedReader().use { it.readText() }
                    inputStream.close()
                }
                conn.disconnect()
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    private object AppContextHolder {
        @Volatile var context: Context? = null
    }
}
