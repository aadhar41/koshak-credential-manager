package com.koshak.app

import android.app.assist.AssistStructure
import android.os.CancellationSignal
import android.service.autofill.AutofillService
import android.service.autofill.Dataset
import android.service.autofill.FillCallback
import android.service.autofill.FillRequest
import android.service.autofill.FillResponse
import android.service.autofill.SaveCallback
import android.service.autofill.SaveRequest
import android.view.autofill.AutofillValue
import android.widget.RemoteViews
import org.json.JSONArray

class AutofillService : AutofillService() {
    override fun onFillRequest(request: FillRequest, cancellationSignal: CancellationSignal, callback: FillCallback) {
        val structure = request.fillContexts.lastOrNull()?.structure ?: run {
            callback.onSuccess(null)
            return
        }
        val nodes = mutableListOf<AssistStructure.ViewNode>()
        fun collect(node: AssistStructure.ViewNode) {
            nodes.add(node)
            for (i in 0 until node.childCount) node.getChildAt(i)?.let(::collect)
        }
        for (i in 0 until structure.windowNodeCount) {
            structure.getWindowNodeAt(i)?.rootViewNode?.let(::collect)
        }

        val usernameNode = nodes.firstOrNull {
            it.autofillHints?.any { hint -> hint.contains("username", true) || hint.contains("email", true) } == true
        }
        val passwordNode = nodes.firstOrNull {
            it.autofillHints?.any { hint -> hint.contains("password", true) } == true
        }
        val domain = nodes.firstNotNullOfOrNull { it.webDomain } ?: structure.activityComponent.packageName
        val index = AutofillBridge.readAutofillIndex(applicationContext)
        val match = (0 until index.length()).asSequence()
            .map { index.getJSONObject(it) }
            .firstOrNull { record ->
                val recordDomain = record.optString("domain").ifEmpty { record.optString("url") }
                val packageName = record.optString("packageName")
                val title = record.optString("title")
                recordDomain.contains(domain, true) ||
                    domain.contains(recordDomain, true) ||
                    packageName == domain ||
                    title.contains(domain, true)
            }
        if (match == null) {
            callback.onSuccess(null)
            return
        }
        val remoteViews = RemoteViews(packageName, android.R.layout.simple_list_item_1)
        remoteViews.setTextViewText(android.R.id.text1, "Koshak • ${match.optString("title")}")
        val datasetBuilder = Dataset.Builder(remoteViews)
        usernameNode?.autofillId?.let {
            datasetBuilder.setValue(it, AutofillValue.forText(match.optString("username").ifEmpty { match.optString("email") }))
        }
        passwordNode?.autofillId?.let {
            datasetBuilder.setValue(it, AutofillValue.forText(match.optString("password")))
        }
        val response = FillResponse.Builder().addDataset(datasetBuilder.build()).build()
        callback.onSuccess(response)
    }

    override fun onSaveRequest(request: SaveRequest, callback: SaveCallback) {
        callback.onSuccess()
    }
}
