import os
from concurrent.futures import ThreadPoolExecutor

from django.contrib.auth.hashers import Argon2PasswordHasher

# All password hashing runs on a small, fixed pool of worker threads.
#
# Why: each hash needs a block of memory, and the C allocator keeps such blocks per thread. A web
# server with dozens of request threads would therefore end up holding one block per thread after
# a class signs in together. With a fixed pool, the memory used by sign-ins is bounded by the pool
# size no matter how many students sign in at once; the others simply wait a fraction of a second.
_pool = ThreadPoolExecutor(max_workers=int(os.environ.get('ARGON2_CONCURRENT', '3')), thread_name_prefix='argon2')


class LeanArgon2PasswordHasher(Argon2PasswordHasher):
    """
    Argon2id with a memory cost sized for a small server.

    Django's default uses about 100 MB of memory for every password check. These parameters follow
    the OWASP recommendation for Argon2id (19 MiB, 2 iterations, 1 lane): still strong, far lighter.

    Hashes created with the old parameters keep working and are upgraded automatically the next
    time their owner signs in.
    """
    memory_cost = int(os.environ.get('ARGON2_MEMORY_KIB', '19456'))
    time_cost = int(os.environ.get('ARGON2_TIME_COST', '2'))
    parallelism = 1

    def encode(self, password, salt):
        return _pool.submit(super().encode, password, salt).result()

    def verify(self, password, encoded):
        return _pool.submit(super().verify, password, encoded).result()
