package com.example.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "comrades")
data class ComradeEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val startDateMillis: Long,
    val endDateMillis: Long,
    val colorHex: Long = COMRADE_COLORS.first(),
    val note: String = "",
    val createdAtMillis: Long = System.currentTimeMillis(),
)

val COMRADE_COLORS: List<Long> = listOf(
    0xFFF4A246, // Sunset Amber
    0xFF6CA6E8, // Sky Blue
    0xFFE85A4F, // Coral Red
    0xFF69C6B8, // Arctic Teal
    0xFFC299E8, // Lavender
    0xFFE6D463, // Sand Yellow
)
