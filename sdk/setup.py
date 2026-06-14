from setuptools import setup, find_packages

setup(
    name="kivviq",
    version="0.1.0",
    description="Execution observability for AI agents",
    author="Founder",
    author_email="your@email.com",
    url="https://github.com/yourusername/kivviq",
    packages=find_packages(),
    python_requires=">=3.9",
    install_requires=[
        "requests>=2.31.0",
        "python-dotenv>=1.0.0",
    ],
    extras_require={
        # pip install kivviq[openai]
        "openai": [
            "openai>=1.0.0",
        ],
        # pip install kivviq[dev]
        "dev": [
            "pytest>=7.4.0",
            "pytest-cov>=4.1.0",
            "openai>=1.0.0",
        ],
    },
    classifiers=[
        "Development Status :: 3 - Alpha",
        "Intended Audience :: Developers",
        "License :: OSI Approved :: MIT License",
        "Programming Language :: Python :: 3.9",
        "Programming Language :: Python :: 3.10",
        "Programming Language :: Python :: 3.11",
        "Programming Language :: Python :: 3.12",
    ],
)