package com.example.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "dmb_events")
data class DmbEventEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String,
    val description: String = "",
    val dateMillis: Long,
    val category: String = EVENT_CATEGORY_PERSONAL,
    val note: String = "",
    val createdAtMillis: Long = System.currentTimeMillis(),
)

const val EVENT_CATEGORY_PERSONAL = "PERSONAL"
const val EVENT_CATEGORY_SERVICE = "SERVICE"
const val EVENT_CATEGORY_MEETING = "MEETING"
const val EVENT_CATEGORY_LEAVE = "LEAVE"
