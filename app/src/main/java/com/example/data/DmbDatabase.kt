package com.example.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [DmbEventEntity::class, ComradeEntity::class, DailyNoteEntity::class],
    version = 3,
    exportSchema = false,
)
abstract class DmbDatabase : RoomDatabase() {
    abstract fun eventDao(): DmbEventDao
    abstract fun comradeDao(): ComradeDao
    abstract fun dailyNoteDao(): DailyNoteDao

    companion object {
        @Volatile
        private var instance: DmbDatabase? = null

        fun getInstance(context: Context): DmbDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    DmbDatabase::class.java,
                    "dmb_timer.db",
                ).fallbackToDestructiveMigration(dropAllTables = true)
                    .build()
                    .also { instance = it }
            }
        }
    }
}
