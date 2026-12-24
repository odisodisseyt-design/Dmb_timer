package com.example.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "daily_notes")
data class DailyNoteEntity(
    @PrimaryKey val dayMillis: Long,
    val text: String,
    val updatedAtMillis: Long = System.currentTimeMillis(),
)
